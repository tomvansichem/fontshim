/// <reference path="../types/fonts.d.ts" />
import { Buffer } from 'node:buffer';
import { create, type Font } from 'fontkit';
import { decompress } from 'wawoff2';
import { detectFontFormat } from './download-font';
import type { FontMetrics } from './extract-metrics';

/** The OpenType axis that `font-weight` maps onto. */
const WEIGHT_AXIS_TAG = 'wght';

/** The range a variable font's weight axis covers. */
export interface WeightAxis {
  min: number;
  default: number;
  max: number;
}

/** A variable font opened once, ready to be measured at any weight. */
export interface VariableFont {
  axis: WeightAxis;
  /**
   * Metrics for one point on the weight axis.
   *
   * Weights outside the axis range are clamped, which is what a browser does
   * with a `font-weight` a variable font cannot reach.
   */
  metricsForWeight(weight: number): FontMetrics;
}

/**
 * The text the width ratio is measured over.
 *
 * Only the ratio between two instances of the *same* font is ever used, never
 * an absolute width, so any systematic bias in the sampling cancels on both
 * sides of the division. Ordinary English prose is used regardless, so that
 * character frequencies land close to the weighting @capsizecss/unpack applies
 * when it produces the `xWidthAvg` this ratio scales.
 */
const WIDTH_SAMPLE = [
  'Typography is the craft of endowing human language with a durable visual form.',
  'A page of text should be quiet, even, and easy on the eye, whether it is a',
  'jotted note, a sixteen-page booklet, or a 900 page reference work.',
  'Quick, deft, unshowy work beats a dazzling display of skill.',
].join(' ');

/**
 * Hand fontkit something it can re-open.
 *
 * `getVariation()` rebuilds the font from its own byte stream, which for a
 * WOFF2 is still Brotli-compressed — it would read the compressed bytes as a
 * table directory and return nonsense. Decompressing to sfnt first is what
 * makes the public API usable at all.
 */
async function toSfnt(buffer: Buffer): Promise<Buffer> {
  if (detectFontFormat(buffer) !== 'woff2') {
    return buffer;
  }
  return Buffer.from(await decompress(buffer));
}

/** Total advance width of the sample, in font units. Marks carry no advance. */
function sampleAdvanceTotal(font: Font): number {
  let total = 0;
  for (const glyph of font.glyphsForString(WIDTH_SAMPLE)) {
    if (glyph.isMark) {
      continue;
    }
    total += glyph.advanceWidth;
  }
  return total;
}

/**
 * Open a font for per-weight measurement.
 *
 * Returns `null` for a static font, which has nothing to instance: every weight
 * of it shares one set of metrics.
 *
 * Only `xWidthAvg` is re-measured. The vertical metrics stay exactly as
 * @capsizecss/unpack read them, because that is the number Capsize's own
 * fallback metrics are comparable with, and because the `MVAR` table that would
 * vary them is not something fontkit applies.
 */
export async function openVariableFont(
  buffer: Buffer,
  baseMetrics: FontMetrics
): Promise<VariableFont | null> {
  // fontkit reads a WOFF2's `fvar` table straight from the compressed file, so
  // the static case — still the common one — never pays for a decompression.
  if (!create(buffer).variationAxes[WEIGHT_AXIS_TAG]) {
    return null;
  }

  const font = create(await toSfnt(buffer));
  const axis = font.variationAxes[WEIGHT_AXIS_TAG];
  if (!axis) {
    return null;
  }

  const defaultTotal = sampleAdvanceTotal(font);
  if (defaultTotal <= 0) {
    return null;
  }

  return {
    axis: { min: axis.min, default: axis.default, max: axis.max },
    metricsForWeight(weight: number): FontMetrics {
      const clamped = Math.min(Math.max(weight, axis.min), axis.max);
      const ratio = sampleAdvanceTotal(font.getVariation({ [WEIGHT_AXIS_TAG]: clamped })) / defaultTotal;

      return {
        ...baseMetrics,
        xWidthAvg: Math.round(baseMetrics.xWidthAvg * ratio),
        subsets: {
          latin: { xWidthAvg: Math.round(baseMetrics.subsets.latin.xWidthAvg * ratio) },
          thai: { xWidthAvg: Math.round(baseMetrics.subsets.thai.xWidthAvg * ratio) },
        },
      };
    },
  };
}
