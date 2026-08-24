import arial from '@capsizecss/metrics/arial';
import helvetica from '@capsizecss/metrics/helvetica';
import timesNewRoman from '@capsizecss/metrics/timesNewRoman';
import courierNew from '@capsizecss/metrics/courierNew';
import type { FallbackFontMetrics } from '../calc/vertical-overrides';

export interface FallbackFont {
  familyName: string;
  localNames: string[];
  category: 'sans-serif' | 'serif' | 'monospace';
  metrics: FallbackFontMetrics;
}

/** The subset of a @capsizecss/metrics entry that we consume. */
interface CapsizeEntry {
  familyName: string;
  fullName: string;
  postscriptName: string;
  ascent: number;
  descent: number;
  lineGap: number;
  unitsPerEm: number;
  xWidthAvg: number;
}

/**
 * Derive a fallback font entry from a @capsizecss/metrics module.
 *
 * `local()` needs the names the operating system actually registers the font
 * under, which is why both the full name and the PostScript name are emitted —
 * "Times New Roman" resolves on one platform, "TimesNewRomanPSMT" on another.
 */
function fromCapsize(entry: CapsizeEntry, category: FallbackFont['category']): FallbackFont {
  const localNames = entry.fullName === entry.postscriptName
    ? [entry.fullName]
    : [entry.fullName, entry.postscriptName];

  return {
    familyName: entry.familyName,
    localNames,
    category,
    metrics: {
      ascent: entry.ascent,
      descent: entry.descent,
      lineGap: entry.lineGap,
      unitsPerEm: entry.unitsPerEm,
      xWidthAvg: entry.xWidthAvg,
    },
  };
}

/**
 * Fallback font metrics, sourced from @capsizecss/metrics rather than copied by hand.
 *
 * This map is no longer what the generated CSS is built from — that is
 * FALLBACK_STACKS, which emits a face per platform font instead of asking the
 * developer to pick one. What survives here is the reference point for the
 * diagnostic width comparison the CLI prints, where a single named font is
 * exactly what is wanted.
 *
 * `system-ui` deliberately has no entry: it is not a font. It resolves to a
 * different typeface on every platform, so a single set of metrics for it is
 * necessarily wrong somewhere.
 */
export const FALLBACK_FONTS: Record<string, FallbackFont> = {
  Arial: fromCapsize(arial, 'sans-serif'),
  Helvetica: fromCapsize(helvetica, 'sans-serif'),
  'Times New Roman': fromCapsize(timesNewRoman, 'serif'),
  'Courier New': fromCapsize(courierNew, 'monospace'),
};

/**
 * Get metrics for a specific fallback font
 */
export function getFallbackFontMetrics(fontName: string): FallbackFontMetrics {
  const font = FALLBACK_FONTS[fontName];
  if (!font) {
    const known = Object.keys(FALLBACK_FONTS).join(', ');
    throw new Error(`Unknown fallback font: ${fontName}. Known fonts: ${known}`);
  }
  return font.metrics;
}

/**
 * Get Arial metrics (default fallback font)
 */
export function getArialMetrics(): FallbackFontMetrics {
  return FALLBACK_FONTS.Arial.metrics;
}
