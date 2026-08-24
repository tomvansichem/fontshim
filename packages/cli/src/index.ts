import { Command } from 'commander';
import { createRequire } from 'module';
import type { CliOptions } from './cli-options';

const HELP_TEXT = `
Examples:
  $ fontshim
      Interactive. Asks where your CSS is, what kind of typeface it is, and
      where to write the result.

  $ fontshim --css-dir src/styles --output-file src/styles/fontshim.css
      Non-interactive. These two flags are required together.

  $ fontshim --css-dir src/styles --output-file fontshim.css --static-dir public
      Add --static-dir when your url() values start with a slash. A path like
      /fonts/inter.woff2 only means something to your web server, so FontShim
      has to be told which folder that is.

Notes:
  Paths are relative to the directory you run the command in.

  Beside the CSS, FontShim writes a proof page: open it to watch the webfont
  swap in and see whether the text moves. It is a check, not part of your site;
  delete it whenever you like, or pass --no-proof to skip it.

  The generated file supplements your CSS and re-declares nothing you already
  wrote. It adds one custom property per font family; pointing your own
  font-family at that property is the one manual step, and the file names it.
`;

/** The version in package.json, so `--version` cannot drift from the release. */
function readVersion(): string {
  const require = createRequire(import.meta.url);
  const pkg = require('../package.json') as { version?: string };
  return pkg.version ?? '0.0.0';
}

async function main() {
  const program = new Command();

  program
    .name('fontshim')
    .description('Generate fallback CSS that keeps text from shifting when a webfont loads.')
    .version(readVersion(), '-v, --version', 'Print the version and exit')
    .option('-c, --css-dir <dir>', 'Directory to scan for CSS files, recursively')
    .option('-t, --category <category>', 'Typeface category: sans-serif, serif or monospace', 'sans-serif')
    .option('-o, --output-file <file>', 'Where to write the generated CSS')
    .option('-s, --static-dir <dir>', 'Folder your server serves, for url() paths starting with /')
    .option('--no-proof', 'Skip the proof page written beside the CSS')
    .option('-i, --interactive', 'Ask the questions even when flags are given')
    .helpOption('-h, --help', 'Show this help and exit')
    .addHelpText('after', HELP_TEXT)
    .parse(process.argv);

  // Commander exits the process on its own for --help and --version, before
  // this line ever runs. Everything past it is a real invocation, so this is
  // where the heavy engine (fontkit, wawoff2, @capsizecss/unpack) earns its
  // load — `--help`/`--version` never pay for it.
  const opts = program.opts();
  const options: CliOptions = {
    cssDir: opts.cssDir,
    category: opts.category,
    categoryExplicit: program.getOptionValueSource('category') === 'cli',
    outputFile: opts.outputFile,
    staticDir: opts.staticDir,
    proof: opts.proof !== false,
    interactive: Boolean(opts.interactive),
  };

  const { runInteractive, runNonInteractive } = await import('./run');

  // A run with nothing to go on asks its questions instead of failing.
  const hasArgs = Boolean(options.cssDir || options.outputFile || options.staticDir);
  if (!hasArgs || options.interactive) {
    await runInteractive(options);
  } else {
    await runNonInteractive(options);
  }
}

main().catch((error: Error) => {
  console.error(`Error: ${error.message}`);
  process.exit(1);
});
