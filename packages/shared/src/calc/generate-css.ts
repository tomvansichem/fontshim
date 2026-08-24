import { createFontStack } from '@capsizecss/core';
import type { FontMetrics } from '../fonts/extract-metrics';
import { getFallbackStack, type FontCategory } from '../constants/fallback-stacks';
import { parseFontWeightRange } from '../css/font-weight';

/** The metrics shape @capsizecss/core accepts, derived from its own signature. */
type FontStackMetrics = Parameters<typeof createFontStack>[0][number];

/** One point on a variable font's weight axis, measured from that instance. */
export interface WeightedMetrics {
  weight: number;
  metrics: FontMetrics;
}

export interface FontCSSInput {
  /** Family name exactly as the project's own @font-face declares it. */
  fontFamily: string;
  fontWeight?: string | number;
  fontStyle?: string;
  metrics?: FontMetrics;
  /**
   * Per-weight metrics for a variable font, one entry per weight the project
   * uses. Two or more entries switch the family to per-weight fallback faces;
   * anything less is a static font and produces one face per platform font.
   */
  instances?: WeightedMetrics[];
  downloadError?: string;
}

export interface GeneratedFamily {
  /** Family name exactly as the project's own @font-face declares it. */
  fontFamily: string;
  /** Custom property holding the complete stack, e.g. `--font-inter`. */
  customProperty: string;
  /** Value of that property: webfont, fallback faces, generic family. */
  fontFamilyStack: string;
  /** Platform fonts a fallback face was generated for, in stack order. */
  fallbackFor: string[];
  /** Weights each platform font was measured at. Empty for a static font. */
  weights: number[];
}

export interface GeneratedCSSOutput {
  full: string;
  families: GeneratedFamily[];
}

export interface GenerateCSSOptions {
  /** Which platform fonts to build the fallback stack from. Default: sans-serif. */
  category?: FontCategory;
}

const RULE_WIDTH = 66;

/**
 * The line that identifies a file as FontShim's own.
 *
 * The CLI reads it back before overwriting anything: a file carrying this
 * marker is a previous run's output and is safe to replace, and one without it
 * belongs to the user.
 */
export const FONTSHIM_FILE_MARKER = 'FontShim: fallback metrics for';

/** Turn a family name into a CSS custom property name: "Playfair Display" -> "--font-playfair-display". */
function toCustomProperty(fontFamily: string): string {
  const slug = fontFamily
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `--font-${slug || 'family'}`;
}

/**
 * Pick the face whose metrics represent the family.
 *
 * Every weight of a static family shares one set of metrics, so the regular
 * upright face is the honest representative. A variable face carries its own
 * per-weight `instances` and is measured at each of them instead.
 */
function pickRepresentative(faces: FontCSSInput[]): FontCSSInput | undefined {
  const usable = faces.filter((face) => face.metrics && !face.downloadError);
  if (usable.length === 0) {
    return undefined;
  }

  const regular = usable.find(
    (face) =>
      String(face.fontWeight ?? '400').trim() === '400' &&
      (face.fontStyle ?? 'normal') === 'normal'
  );
  return regular ?? usable[0];
}

/** Two metrics readings that would produce the identical fallback face. */
function metricsEqual(a: FontMetrics, b: FontMetrics): boolean {
  return (
    a.ascent === b.ascent &&
    a.descent === b.descent &&
    a.lineGap === b.lineGap &&
    a.unitsPerEm === b.unitsPerEm &&
    a.xWidthAvg === b.xWidthAvg &&
    a.subsets.latin.xWidthAvg === b.subsets.latin.xWidthAvg &&
    a.subsets.thai.xWidthAvg === b.subsets.thai.xWidthAvg
  );
}

/** A weighted metrics block, plus the style it was measured under. */
type StyledBlock = WeightedMetrics & { style: string };

interface WeightSelection {
  blocks: StyledBlock[];
  /**
   * True when `blocks` reflects a genuine per-face measurement — even a
   * single block, which for a variable font is still an off-default
   * instance — as opposed to one representative face standing in for a
   * family where neither weight nor style was ever a distinct axis. Only the
   * former is worth reporting as "measured at weight N".
   */
  measured: boolean;
}

/**
 * Which (weight, style, metrics) triples a family's fallback needs.
 *
 * A variable font's own `instances` are the common case this was built for:
 * one file, several weights, already measured from that file — style is
 * constant across them, since an italic variable file is a separate
 * `@font-face` FontShim treats as its own family member. But a family can
 * also ship as several *static* files — one per weight, or a separate italic
 * alongside the upright, the ordinary way to self-host a non-variable
 * webfont — and each of those faces carries its own real metrics from its
 * own file, with no `instances` on any of them. Picking a single
 * "representative" face for the whole family, as this used to do
 * unconditionally, threw the other files' real measurements away and
 * silently gave every weight (and every style) the regular face's
 * size-adjust — exactly the problem variable-font instancing exists to fix,
 * resurfacing for the more common case of separate files. Faces whose
 * metrics are identical (a family declared once, or under more than one
 * descriptor pointing at the same file) still collapse to one block: only a
 * genuine difference earns its own face.
 */
function pickWeightedMetrics(
  usable: FontCSSInput[],
  representative: FontCSSInput
): WeightSelection {
  if (representative.instances?.length) {
    const style = representative.fontStyle ?? 'normal';
    return {
      blocks: representative.instances.map((instance) => ({ ...instance, style })),
      measured: true,
    };
  }

  const distinct: StyledBlock[] = [];
  for (const face of usable) {
    const metrics = face.metrics as FontMetrics;
    if (!distinct.some((block) => metricsEqual(block.metrics, metrics))) {
      const weight = parseFontWeightRange(String(face.fontWeight ?? '400'))?.min ?? 400;
      const style = face.fontStyle ?? 'normal';
      distinct.push({ weight, style, metrics });
    }
  }

  if (distinct.length <= 1) {
    return {
      blocks: [
        {
          weight: 400,
          style: representative.fontStyle ?? 'normal',
          metrics: representative.metrics as FontMetrics,
        },
      ],
      measured: false,
    };
  }

  const byKey = new Map<string, StyledBlock>();
  for (const block of distinct) {
    const key = `${block.weight}|${block.style}`;
    if (!byKey.has(key)) {
      byKey.set(key, block);
    }
  }
  return {
    blocks: [...byKey.values()].sort((a, b) => a.weight - b.weight || a.style.localeCompare(b.style)),
    measured: true,
  };
}

/** Group faces by family, preserving the order families first appear in. */
function groupByFamily(fonts: FontCSSInput[]): Map<string, FontCSSInput[]> {
  const groups = new Map<string, FontCSSInput[]>();
  for (const font of fonts) {
    const existing = groups.get(font.fontFamily);
    if (existing) {
      existing.push(font);
    } else {
      groups.set(font.fontFamily, [font]);
    }
  }
  return groups;
}

/** `Inter, "Inter Fallback: Arial", Arial` -> the same list, one family per line. */
function formatStackValue(customProperty: string, stack: string): string {
  const families = stack.split(', ');
  return `  ${customProperty}:\n${families.map((family) => `    ${family}`).join(',\n')};`;
}

/** The instruction block. Long, because it is the only part that is not optional reading. */
function buildHeader(families: GeneratedFamily[]): string {
  const rule = '─'.repeat(RULE_WIDTH);
  const plural = families.length === 1 ? 'family' : 'families';
  const nameWidth = Math.max(...families.map((family) => family.fontFamily.length));

  const instructions = families.map(
    (family) =>
      `       ${family.fontFamily.padEnd(nameWidth)}  ->  font-family: var(${family.customProperty});`
  );

  return `/* ${rule}

   ${FONTSHIM_FILE_MARKER} ${families.length} font ${plural}.

   ONE STEP LEFT. Nothing in this file has any effect until your
   own stylesheets point font-family at these variables:

${instructions.join('\n')}

   Keep your own @font-face rules exactly as they are. This file
   only adds the fallback faces they were missing, so text keeps
   its size and line height while the webfont is still loading.

   ${rule} */`;
}

/** The `:root` block that makes the required change a one-liner in the user's CSS. */
function buildRootBlock(families: GeneratedFamily[]): string {
  const declarations = families.map((family) => {
    const count = family.fallbackFor.length;
    const noun = count === 1 ? 'platform font' : 'platform fonts';
    const weights =
      family.weights.length > 1
        ? ` at ${family.weights.length} weights`
        : family.weights.length === 1
          ? ` at weight ${family.weights[0]}`
          : '';
    return `  /* ${family.fontFamily}, measured against ${count} ${noun}${weights} */\n${formatStackValue(
      family.customProperty,
      family.fontFamilyStack
    )}`;
  });

  return `:root {\n${declarations.join('\n\n')}\n}`;
}

/** The webfont side of a Capsize font stack. */
function toStackMetrics(fontFamily: string, metrics: FontMetrics): FontStackMetrics {
  return {
    familyName: fontFamily,
    ascent: metrics.ascent,
    descent: metrics.descent,
    lineGap: metrics.lineGap,
    unitsPerEm: metrics.unitsPerEm,
    xWidthAvg: metrics.xWidthAvg,
    subsets: metrics.subsets,
  };
}

/**
 * Capsize packs its faces without a blank line between them; at five faces per
 * family that reads as one wall of numbers.
 */
function spaceOutFaces(fontFaces: string): string {
  return fontFaces.trim().replace(/}\n@font-face/g, '}\n\n@font-face');
}

/**
 * Generate the fallback CSS for a set of analyzed @font-face rules.
 *
 * The maths is Capsize's: `createFontStack()` emits one `@font-face` per
 * platform font, each with the overrides computed for that font specifically.
 * A face whose `local()` does not resolve is skipped by the browser, so every
 * visitor lands on the one measured for the font their machine actually has.
 *
 * The output supplements the project's CSS rather than replacing it: no
 * original `@font-face` is re-declared, so the file can be imported alongside
 * whatever is already there without duplicating a single declaration.
 */
export function generateCSS(
  fonts: FontCSSInput[],
  options: GenerateCSSOptions = {}
): GeneratedCSSOutput {
  const category = options.category ?? 'sans-serif';

  const families: GeneratedFamily[] = [];
  const sections: string[] = [];
  const usedProperties = new Set<string>();

  for (const [fontFamily, faces] of groupByFamily(fonts)) {
    const representative = pickRepresentative(faces);
    if (!representative?.metrics) {
      continue;
    }

    // A font is never its own fallback, so the family drops out of its own stack.
    const platformFonts = getFallbackStack(category, fontFamily);
    if (platformFonts.length === 0) {
      continue;
    }

    // A variable font, or a family shipped as several static files — one per
    // weight, or a separate italic alongside the upright — is measured once
    // per face the project uses. Past one face, each measurement needs its
    // own @font-face carrying whichever of weight and style actually varies,
    // so the browser picks it exactly as it picks the real one. With only
    // one face there is nothing to pick between, and it stays as plain as a
    // static font's — only measured from the right instance.
    const usable = faces.filter((face) => face.metrics && !face.downloadError);
    const { blocks: weightedMetrics, measured } = pickWeightedMetrics(usable, representative);
    const perWeight = new Set(weightedMetrics.map((block) => block.weight)).size > 1;
    const perStyle = new Set(weightedMetrics.map((block) => block.style)).size > 1;

    const blocks = weightedMetrics.map(({ weight, style, metrics }) => ({
      weight,
      style,
      stack: createFontStack(
        [toStackMetrics(fontFamily, metrics), ...platformFonts],
        perWeight || perStyle
          ? {
              fontFaceProperties: {
                ...(perWeight ? { fontWeight: String(weight) } : {}),
                ...(perStyle ? { fontStyle: style } : {}),
              },
            }
          : undefined
      ),
    }));

    // Every block chains the same family names, so any of them states the stack.
    const stack = blocks[0].stack;

    let customProperty = toCustomProperty(fontFamily);
    let suffix = 2;
    while (usedProperties.has(customProperty)) {
      customProperty = `${toCustomProperty(fontFamily)}-${suffix}`;
      suffix += 1;
    }
    usedProperties.add(customProperty);

    families.push({
      fontFamily,
      customProperty,
      // Capsize chains the fallback faces and the platform families themselves,
      // but stops short of the generic keyword that ends every real stack.
      fontFamilyStack: `${stack.fontFamily}, ${category}`,
      fallbackFor: platformFonts.map((font) => font.familyName),
      weights: measured ? [...new Set(weightedMetrics.map((block) => block.weight))].sort((a, b) => a - b) : [],
    });

    const heading = ` ${fontFamily} `;
    const padding = Math.max(RULE_WIDTH - heading.length - 3, 3);
    // Each face is labelled with whichever of weight and style actually
    // varies, and set apart; the label hugs the faces it describes, the way
    // the family rule hugs the family's own block.
    const fallbackFaces = perWeight || perStyle
      ? `\n${blocks
          .map((block) => {
            const label = [perWeight ? `weight ${block.weight}` : null, perStyle ? block.style : null]
              .filter((part) => part !== null)
              .join(', ');
            return `/* ${label} */\n${spaceOutFaces(block.stack.fontFaces)}`;
          })
          .join('\n\n')}`
      : spaceOutFaces(stack.fontFaces);
    sections.push(`/* ──${heading}${'─'.repeat(padding)} */\n${fallbackFaces}`);
  }

  if (families.length === 0) {
    return { full: '', families: [] };
  }

  const full = [buildHeader(families), buildRootBlock(families), ...sections].join('\n\n');

  return { full: `${full}\n`, families };
}
