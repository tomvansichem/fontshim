import { fromBuffer } from '@capsizecss/unpack';

export interface FontMetrics {
  ascent: number;
  descent: number;
  lineGap: number;
  unitsPerEm: number;
  capHeight: number;
  xHeight: number;
  xWidthAvg: number;
  /** Per-subset average widths, as unpack reports them. `createFontStack()` reads these. */
  subsets: Record<'latin' | 'thai', { xWidthAvg: number }>;
}

export interface ExtractMetricsResult {
  metrics: FontMetrics;
  familyName: string;
}

/**
 * Extract font metrics from a font buffer using @capsizecss/unpack.
 *
 * `xWidthAvg` is taken as unpack reports it: a frequency-weighted mean advance
 * width over the subset's sample text. It must not be recomputed by hand — the
 * fallback metrics we compare against are produced the same way, and an
 * unweighted average is a different quantity that is not comparable to them.
 */
export async function extractMetrics(buffer: Buffer): Promise<ExtractMetricsResult> {
  try {
    const unpacked = await fromBuffer(buffer);

    const metrics: FontMetrics = {
      ascent: unpacked.ascent,
      descent: unpacked.descent,
      lineGap: unpacked.lineGap,
      unitsPerEm: unpacked.unitsPerEm,
      capHeight: unpacked.capHeight,
      xHeight: unpacked.xHeight,
      xWidthAvg: unpacked.xWidthAvg,
      subsets: unpacked.subsets,
    };

    return {
      metrics,
      familyName: unpacked.familyName,
    };
  } catch (error) {
    throw new Error(`Failed to extract font metrics: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/**
 * Validate that all required metrics are present and sane.
 *
 * Deliberately looser than @capsizecss/unpack's own validation, which rejects
 * fonts with valid-but-unusual metrics. Descent is negative in font tables and
 * is therefore not bounded here.
 */
export function validateMetrics(metrics: FontMetrics): boolean {
  return (
    metrics.unitsPerEm > 0 &&
    metrics.ascent >= 0 &&
    metrics.lineGap >= 0 &&
    metrics.capHeight >= 0 &&
    metrics.capHeight <= metrics.unitsPerEm &&
    metrics.xHeight >= 0 &&
    metrics.xHeight <= metrics.unitsPerEm &&
    metrics.xWidthAvg >= 0
  );
}
