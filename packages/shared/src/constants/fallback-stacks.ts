import appleSystem from '@capsizecss/metrics/appleSystem';
import segoeUI from '@capsizecss/metrics/segoeUI';
import roboto from '@capsizecss/metrics/roboto';
import helveticaNeue from '@capsizecss/metrics/helveticaNeue';
import arial from '@capsizecss/metrics/arial';
import georgia from '@capsizecss/metrics/georgia';
import timesNewRoman from '@capsizecss/metrics/timesNewRoman';
import courierNew from '@capsizecss/metrics/courierNew';

/**
 * The generic family a webfont belongs to. Determines which platform fonts the
 * fallback stack is built from — nothing more; the overrides do the real work.
 */
export type FontCategory = 'sans-serif' | 'serif' | 'monospace';

/** The metrics `createFontStack()` consumes. Exactly the shape @capsizecss/metrics exports. */
export interface PlatformFontMetrics {
  familyName: string;
  fullName: string;
  postscriptName: string;
  ascent: number;
  descent: number;
  lineGap: number;
  unitsPerEm: number;
  xWidthAvg: number;
  subsets: Record<'latin' | 'thai', { xWidthAvg: number }>;
}

/**
 * Platform fonts to generate a fallback face for, per category.
 *
 * There is no "pick a fallback font" question because the developer cannot
 * answer it: the fallback is resolved on the visitor's device, not theirs. Every
 * font here gets its own `@font-face` with its own overrides, chained in one
 * stack; a face whose `local()` does not resolve is skipped by the browser, so
 * each OS lands on the one computed for the font it actually has. For Inter that
 * is the difference between `size-adjust: 114.65%` on macOS and `107.12%` on a
 * machine falling through to Arial.
 *
 * Order matters — it is the order the browser tries them in, so the most likely
 * match per platform comes first, ending with the one every machine has.
 *
 * Only fonts that @capsizecss/metrics actually measures can appear here. That is
 * why the monospace stack is a single entry: Menlo, Consolas, SF Mono and
 * DejaVu Sans Mono have no published metrics, and inventing them would be worse
 * than falling through to Courier New, which every platform ships.
 */
export const FALLBACK_STACKS: Record<FontCategory, PlatformFontMetrics[]> = {
  'sans-serif': [appleSystem, segoeUI, roboto, helveticaNeue, arial],
  serif: [georgia, timesNewRoman],
  monospace: [courierNew],
};

/** Every category, in the order they are offered to the user. */
export const FONT_CATEGORIES: FontCategory[] = ['sans-serif', 'serif', 'monospace'];

/**
 * Look up the platform fonts for a category.
 *
 * `excludeFamily` drops the webfont's own family from the stack. A project that
 * self-hosts Roboto would otherwise get a `"Roboto Fallback: Roboto"` face
 * measured against itself — an override of exactly 100% that says nothing and
 * reads like a bug.
 *
 * @throws if the category is not one of the three generic families.
 */
export function getFallbackStack(
  category: FontCategory,
  excludeFamily?: string
): PlatformFontMetrics[] {
  const stack = FALLBACK_STACKS[category];
  if (!stack) {
    throw new Error(
      `Unknown font category: ${category}. Known categories: ${FONT_CATEGORIES.join(', ')}`
    );
  }

  if (!excludeFamily) {
    return stack;
  }

  const excluded = excludeFamily.trim().toLowerCase();
  return stack.filter((font) => font.familyName.toLowerCase() !== excluded);
}
