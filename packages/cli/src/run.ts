import {
  intro,
  text,
  select,
  confirm,
  outro,
  log,
  note,
  spinner,
  isCancel,
  path as pathPrompt,
} from '@clack/prompts';
import pc from 'picocolors';
import path from 'path';
import fs from 'fs';
import { scanCssDirectory, type ScanResult } from './scan-css';
import { processFontFaces, formatSizeAdjustRange, type ProcessedFont } from './process-fonts';
import { explainFontFailure, type ExplainedFailure } from './explain-error';
import { inspectOutputPath, writeCssFile, type OutputTarget } from './output-file';
import { buildProofInput, formatBytes, proofPathFor } from './proof';
import { suggestCssDir, suggestCategory } from './detect-defaults';
import { brandName, TAGLINE } from './brand';
import { toDisplayPath } from './display-path';
import type { CliOptions } from './cli-options';
import {
  generateCSS,
  generateProof,
  detectUppercaseUsage,
  FONT_CATEGORIES,
  type FontCategory,
  type GeneratedFamily,
} from '@fontshim/shared';

const CATEGORY_OPTIONS = [
  { value: 'sans-serif', label: 'Sans-serif', hint: 'Inter, Helvetica, Roboto, most UI fonts' },
  { value: 'serif', label: 'Serif', hint: 'Playfair, Merriweather, most body text in print' },
  { value: 'monospace', label: 'Monospace', hint: 'JetBrains Mono, Fira Code, code faces' },
] as const;

/** No .css files were found under the scanned directory. */
function noCssFilesMessage(cssDir: string): [headline: string, hint: string] {
  return [
    `No .css files under ${toDisplayPath(cssDir)}.`,
    'FontShim reads plain CSS. Sass, Less and CSS-in-JS only become CSS when your build runs, so point it at the built output instead.',
  ];
}

/** CSS files were found, but none of them declare an `@font-face`. */
function noFontFacesMessage(fileCount: number): [headline: string, hint: string] {
  return [
    `No @font-face rules in those ${plural(fileCount, 'file')}.`,
    'FontShim works from @font-face rules with a url() source, which is where the font file is named. A <link> or @import pointing at Google Fonts (or another CDN) only points at a stylesheet holding those rules, and FontShim doesn\'t follow either. Save that stylesheet\'s response (e.g. from https://fonts.googleapis.com/css2?family=...) into your CSS folder (its own url()s can stay remote), or self-host the fonts.',
  ];
}

/** "1 file" vs "3 files" — every count the CLI prints goes through this rather than a bare "(s)". */
function plural(count: number, word: string, pluralWord = `${word}s`): string {
  return `${count} ${count === 1 ? word : pluralWord}`;
}

/**
 * Validate a category coming from the command line.
 *
 * @throws if it is not one of the three generic families.
 */
function parseCategory(value: string | undefined): FontCategory {
  if (!value) {
    return 'sans-serif';
  }
  const normalized = value.toLowerCase() === 'sans' ? 'sans-serif'
    : value.toLowerCase() === 'mono' ? 'monospace'
    : value.toLowerCase();

  if (!FONT_CATEGORIES.includes(normalized as FontCategory)) {
    throw new Error(
      `Unknown category "${value}". Use one of: ${FONT_CATEGORIES.join(', ')}.`
    );
  }
  return normalized as FontCategory;
}

/**
 * The instruction the whole output depends on: which variable replaces which
 * font-family. Printed after the file is written, because that is where the
 * user is looking.
 */
function formatNextStep(families: GeneratedFamily[], outputFile: string): string {
  const nameWidth = Math.max(...families.map((family) => family.fontFamily.length));
  const lines = families.map(
    (family) =>
      `${pc.dim(family.fontFamily.padEnd(nameWidth))}  ${pc.bold(`font-family: var(${family.customProperty});`)}`
  );

  return [
    `Import ${pc.bold(outputFile)}, then point your own CSS at these:`,
    '',
    ...lines,
    '',
    pc.dim('Until you do, nothing in the generated file has any effect.'),
  ].join('\n');
}

/**
 * A variable font whose weights the stylesheets never name.
 *
 * Worth saying out loud: the file supports per-weight fallbacks, and the run
 * produced a single one anyway, because nothing in the CSS said which weights
 * the project renders.
 */
function describeUninstancedFonts(fonts: ProcessedFont[]): string[] {
  return fonts
    .filter((font) => font.weightAxis && !font.instances)
    .map(
      (font) =>
        `${font.fontFamily} is variable (${font.weightAxis!.min}–${font.weightAxis!.max}), but no font-weight declarations were found in your CSS. Its fallback was measured from the default instance.`
    );
}

/**
 * A rule that renders one of FontShim's fonts as uppercase.
 *
 * `size-adjust` is calibrated against mixed-case prose; capital letters are
 * systematically wider than that average, so uppercase text sits off the
 * calibration in one direction — a real, measured effect, not a guess. There is
 * no CSS mechanism to correct it conditionally, so it is reported, not fixed.
 */
function describeUppercaseUsage(usages: ReturnType<typeof detectUppercaseUsage>): string[] {
  return usages.map(
    ({ selector, fontFamily }) =>
      `${selector} renders ${fontFamily} as uppercase. size-adjust is calibrated against mixed-case text and typically under-corrects uppercase by several percentage points, so this element may shift more than the rest of the page.`
  );
}

/**
 * Everything the run says out loud.
 *
 * Both modes speak through this, so a message written once appears in both;
 * only the rendering differs — clack's boxes when someone is watching, plain
 * lines when the output is going into a log.
 */
interface Reporter {
  /** A section header — Scanning, Measuring, Writing — so a run reads in stages, not a flat list. */
  phase(title: string): void;
  /** Start a long phase. */
  busy(message: string): void;
  /** End it, replacing the line with the outcome. */
  done(message: string): void;
  success(message: string): void;
  warn(message: string): void;
  /** A font that could not be measured, with the reason and what to do. */
  failure(failure: ExplainedFailure): void;
  /** The run cannot continue. Always the last thing printed. */
  fatal(message: string, hint?: string): void;
  /** The one instruction the output depends on. */
  nextStep(families: GeneratedFamily[], outputFile: string): void;
  /**
   * Ask before replacing a file FontShim did not write, and say what happened
   * when the answer is no. Declining is a decision, not a failure, so the two
   * modes phrase it differently.
   */
  allowOverwrite(absolutePath: string): Promise<boolean>;
}

function createInteractiveReporter(): Reporter {
  let active: ReturnType<typeof spinner> | undefined;

  const stop = (message: string) => {
    active?.stop(message);
    active = undefined;
  };

  return {
    phase: (title) => log.step(pc.bold(title)),
    busy(message) {
      active = spinner();
      active.start(message);
    },
    done(message) {
      stop(message);
    },
    success: (message) => log.success(message),
    warn: (message) => log.warn(message),
    failure: ({ headline, hint }) => log.error(hint ? `${headline}\n${pc.dim(hint)}` : headline),
    fatal(message, hint) {
      stop('Failed');
      log.error(hint ? `${message}\n${pc.dim(hint)}` : message);
    },
    nextStep: (families, outputFile) => note(formatNextStep(families, outputFile), 'One step left'),
    async allowOverwrite(absolutePath) {
      const answer = await confirm({
        message: `${toDisplayPath(absolutePath)} exists and was not written by FontShim. Overwrite it?`,
        initialValue: false,
      });
      if (isCancel(answer) || !answer) {
        log.info(`Left ${toDisplayPath(absolutePath)} as it is.`);
        return false;
      }
      return true;
    },
  };
}

function createPlainReporter(): Reporter {
  const fatal = (message: string, hint?: string) => {
    console.error(`Error: ${message}`);
    if (hint) {
      console.error(`  ${hint}`);
    }
  };

  return {
    phase: (title) => console.log(`\n${title}`),
    busy: (message) => console.log(message),
    done: (message) => console.log(message),
    success: (message) => console.log(`  ${message}`),
    warn: (message) => console.warn(`  ${message}`),
    failure: ({ headline, hint }) => {
      console.warn(`  ${headline}`);
      if (hint) {
        console.warn(`    ${hint}`);
      }
    },
    fatal,
    nextStep(families, outputFile) {
      console.log('\nOne step left');
      console.log(formatNextStep(families, outputFile));
    },
    // Nothing is there to answer the question, so the answer is always no.
    async allowOverwrite(absolutePath) {
      fatal(
        `${toDisplayPath(absolutePath)} exists and was not written by FontShim.`,
        'It only ever replaces its own output. Choose another path, or delete that file first.'
      );
      return false;
    },
  };
}

interface RunSettings {
  cssDir: string;
  category: FontCategory;
  outputFile: string;
  staticDir?: string;
  /** Write the proof page beside the CSS. On unless --no-proof was passed. */
  proof: boolean;
}

/**
 * Decide whether the output path can be written to, asking first when the file
 * belongs to someone else. Checked before any measuring, so a typo in
 * `--output-file` costs nothing.
 */
async function resolveOutputTarget(
  outputFile: string,
  reporter: Reporter
): Promise<string | undefined> {
  const target: OutputTarget = inspectOutputPath(outputFile);

  if (target.kind === 'occupied' && target.reason === 'directory') {
    reporter.fatal(
      `${toDisplayPath(target.absolutePath)} is a directory.`,
      'Give --output-file a file name, for example src/styles/fontshim.css.'
    );
    return undefined;
  }

  if (target.kind === 'occupied' && !(await reporter.allowOverwrite(target.absolutePath))) {
    return undefined;
  }

  return target.absolutePath;
}

/**
 * Scan, measure, write. The whole run, once, for both modes.
 *
 * `preScan` lets a caller who already scanned — the interactive flow does,
 * to pick a category default — skip doing it again and printing it twice.
 *
 * @returns true when a file was written.
 */
async function run(settings: RunSettings, reporter: Reporter, preScan?: ScanResult): Promise<boolean> {
  const cssDir = path.resolve(process.cwd(), settings.cssDir);
  if (!fs.existsSync(cssDir)) {
    reporter.fatal(
      `Directory not found: ${cssDir}`,
      `Paths are relative to ${process.cwd()}.`
    );
    return false;
  }

  const outputPath = await resolveOutputTarget(settings.outputFile, reporter);
  if (!outputPath) {
    return false;
  }

  reporter.phase('Scanning');
  let scan: ScanResult;
  if (preScan) {
    scan = preScan;
    reporter.success(`Found ${plural(scan.files.length, 'CSS file')}`);
  } else {
    reporter.busy('Looking for CSS files...');
    scan = await scanCssDirectory(cssDir);
    reporter.done(`Found ${plural(scan.files.length, 'CSS file')}`);
  }

  if (scan.files.length === 0) {
    const [headline, hint] = noCssFilesMessage(cssDir);
    reporter.fatal(headline, hint);
    return false;
  }

  if (scan.fontFaces.length === 0) {
    const [headline, hint] = noFontFacesMessage(scan.files.length);
    reporter.fatal(headline, hint);
    return false;
  }

  reporter.success(`Found ${plural(scan.fontFaces.length, '@font-face declaration')}`);

  reporter.phase('Measuring');
  reporter.busy('Measuring fonts...');
  const fonts = await processFontFaces(
    scan.fontFaces,
    cssDir,
    settings.category,
    scan.fontWeights,
    settings.staticDir
  );
  reporter.done(`Measured ${plural(fonts.length, 'font')}`);

  const failed = fonts.filter((font) => font.error);

  for (const font of fonts.filter((font) => !font.error)) {
    const range = formatSizeAdjustRange(font);
    const weight = font.fontWeight || '400';
    reporter.success(`${font.fontFamily} ${pc.dim(`(${weight})`)}  ${pc.dim(range ?? '')}`);
  }

  for (const font of failed) {
    reporter.failure(explainFontFailure(font, { staticDir: settings.staticDir }));
  }

  for (const notice of describeUninstancedFonts(fonts)) {
    reporter.warn(notice);
  }

  const cssOutput = generateCSS(
    fonts
      .filter((font) => !font.error)
      .map((font) => ({
        fontFamily: font.fontFamily,
        fontWeight: font.fontWeight || '400',
        fontStyle: font.fontStyle || 'normal',
        metrics: font.metrics,
        instances: font.instances,
      })),
    { category: settings.category }
  );

  if (cssOutput.families.length === 0) {
    reporter.fatal(
      `Nothing was measured, so nothing was written: all ${plural(failed.length, 'font')} failed to load.`,
      'Every reason is listed above; fixing any one of them is enough to produce a file.'
    );
    return false;
  }

  const uppercaseUsages = detectUppercaseUsage(
    scan.totalCss,
    cssOutput.families.map((family) => family.fontFamily)
  );
  for (const notice of describeUppercaseUsage(uppercaseUsages)) {
    reporter.warn(notice);
  }

  reporter.phase('Writing');
  writeCssFile(outputPath, cssOutput.full);
  reporter.success(`Wrote ${toDisplayPath(outputPath)}`);

  if (settings.proof) {
    writeProof(outputPath, cssOutput.families, fonts, settings.category, reporter);
  }

  reporter.nextStep(cssOutput.families, toDisplayPath(outputPath));
  return true;
}

/**
 * Write the page that shows the overrides working, beside the CSS it proves.
 *
 * Never fatal: the stylesheet is the product, and a proof page that cannot be
 * written is worth a sentence, not a failed run.
 */
function writeProof(
  cssPath: string,
  families: GeneratedFamily[],
  fonts: ProcessedFont[],
  category: FontCategory,
  reporter: Reporter
): void {
  const proofPath = proofPathFor(cssPath);
  const existing = inspectOutputPath(proofPath);

  if (existing.kind === 'occupied') {
    reporter.warn(
      `Left ${toDisplayPath(proofPath)} alone: FontShim did not write it, so the proof page was skipped.`
    );
    return;
  }

  const input = buildProofInput(families, fonts);
  if (input.length === 0) {
    return;
  }

  try {
    const proof = generateProof(input, { cssHref: path.basename(cssPath), category });
    writeCssFile(proofPath, proof.html);
    reporter.success(
      `Wrote ${toDisplayPath(proofPath)} ${pc.dim(`(${formatBytes(proof.embeddedBytes)} of embedded fonts, open it to watch the swap)`)}`
    );
  } catch (error) {
    reporter.warn(`Could not write the proof page: ${(error as Error).message}`);
  }
}

export async function runInteractive(options: CliOptions) {
  intro(`${brandName()} ${pc.dim(`· ${TAGLINE}`)}`);

  const cwd = process.cwd();
  const cssDirInput = await pathPrompt({
    message: `Where are your CSS files?\n${pc.dim('FontShim reads plain .css files for @font-face rules, not Sass, Less, or CSS-in-JS.')}`,
    root: cwd,
    directory: true,
    initialValue: options.cssDir || suggestCssDir(cwd),
    validate(value) {
      const resolved = path.resolve(cwd, value || '.');
      if (!fs.existsSync(resolved)) {
        return 'That directory does not exist yet.';
      }
      if (!fs.statSync(resolved).isDirectory()) {
        return 'That is a file, not a directory.';
      }
      return undefined;
    },
  });

  if (isCancel(cssDirInput)) {
    outro('Cancelled');
    return;
  }

  // clack's path() picker always browses in absolute-path space, so a run
  // that falls back to `suggestCssDir`'s absolute default (no conventional
  // directory nearby) can hand back an absolute answer even after the user
  // just picked a subdirectory. Relativise it here so every prompt and
  // message after this one — starting with the output-file default below —
  // reads the way the rest of the CLI already does.
  const cssDir = toDisplayPath(path.resolve(cwd, String(cssDirInput)));
  const reporter = createInteractiveReporter();

  let preScan: ScanResult;
  try {
    preScan = await scanCssDirectory(path.resolve(cwd, cssDir));
  } catch (error) {
    reporter.fatal((error as Error).message);
    outro('Nothing written.');
    process.exitCode = 1;
    return;
  }

  if (preScan.files.length === 0) {
    reporter.fatal(...noCssFilesMessage(path.resolve(cwd, cssDir)));
    outro('Nothing written.');
    return;
  }

  const families = [...new Set(preScan.fontFaces.map((face) => face.fontFamily))];

  if (families.length === 0) {
    reporter.fatal(...noFontFacesMessage(preScan.files.length));
    outro('Nothing written.');
    return;
  }

  log.success(
    `Found ${plural(preScan.fontFaces.length, '@font-face declaration')} across ${plural(preScan.files.length, 'file')}: ${families.join(', ')}`
  );

  const category = await select({
    message: `What kind of typeface is ${families.length > 1 ? 'this' : families[0]}?\n${pc.dim("Picks which platform fonts the fallback is measured against. The file covers all of them, so an OS without one just skips it.")}`,
    options: [...CATEGORY_OPTIONS],
    initialValue: options.categoryExplicit ? parseCategory(options.category) : suggestCategory(families),
  });

  if (isCancel(category)) {
    outro('Cancelled');
    return;
  }

  const suggestedOutput = options.outputFile || path.join(cssDir, 'fontshim.css');
  const outputFile = await text({
    message: `Where should the generated CSS go?\n${pc.dim('FontShim writes only this file: import it once from your own CSS, nothing else is touched.')}`,
    placeholder: suggestedOutput,
    defaultValue: suggestedOutput,
  });

  if (isCancel(outputFile)) {
    outro('Cancelled');
    return;
  }

  try {
    const wrote = await run(
      {
        cssDir,
        category: category as FontCategory,
        outputFile: String(outputFile),
        staticDir: options.staticDir,
        proof: options.proof,
      },
      reporter,
      preScan
    );
    outro(wrote ? 'Done.' : 'Nothing written.');
  } catch (error) {
    reporter.fatal((error as Error).message);
    outro('Nothing written.');
    process.exitCode = 1;
  }
}

export async function runNonInteractive(options: CliOptions) {
  const reporter = createPlainReporter();

  if (!options.cssDir || !options.outputFile) {
    reporter.fatal(
      'Missing required arguments.',
      '--css-dir and --output-file are required together. Run fontshim with no flags to be asked instead, or fontshim --help for examples.'
    );
    process.exit(1);
  }

  let category: FontCategory;
  try {
    category = parseCategory(options.category);
  } catch (error) {
    reporter.fatal((error as Error).message);
    process.exit(1);
  }

  console.log(`${brandName()} ${pc.dim(`· ${TAGLINE}`)}`);
  console.log(`CSS directory: ${options.cssDir}`);
  console.log(`Category: ${category}`);
  console.log(`Output file: ${options.outputFile}`);
  if (options.staticDir) {
    console.log(`Static directory: ${options.staticDir}`);
  }

  try {
    const wrote = await run(
      {
        cssDir: options.cssDir,
        category,
        outputFile: options.outputFile,
        staticDir: options.staticDir,
        proof: options.proof,
      },
      reporter
    );
    if (!wrote) {
      process.exit(1);
    }
  } catch (error) {
    reporter.fatal((error as Error).message);
    process.exit(1);
  }
}
