import url from 'url';
import path from 'path';
import {
  downloadFont,
  selectBestFontUrl,
  extractMetrics,
  calculateVerticalOverrides,
  calculateHorizontalCompensation,
  getFallbackStack,
  openVariableFont,
} from '@fontshim/shared';
import { resolveFontUrlEnhanced } from '@fontshim/shared';
import type {
  FontCategory,
  FontDownloadResult,
  FontMetrics,
  FontWeightRange,
  PlatformFontMetrics,
  VerticalOverrideResult,
  HorizontalCompensationResult,
  WeightAxis,
  WeightedMetrics,
} from '@fontshim/shared';
import type { ParsedFontFace } from './scan-css';

/** One platform font's overrides, so the CLI can report the spread across the stack. */
export interface PlatformOverride {
  platformFont: string;
  overrides: VerticalOverrideResult;
}

/** How far size-adjust travels across the platform stack at one weight. */
export interface WeightSpread {
  weight: number;
  /** Lowest and highest size-adjust across the stack, as plain percentages. */
  low: number;
  high: number;
}

export interface ProcessedFont {
  fontFamily: string;
  fontWeight: string;
  fontStyle: string;
  srcUrl: string;
  resolvedUrl: string;
  sourceFile?: string;
  metrics?: FontMetrics;
  /** One entry per platform font in the category's stack, in stack order. */
  platformOverrides?: PlatformOverride[];
  /** The file's weight axis, when it is a variable font. */
  weightAxis?: WeightAxis;
  /** Metrics per weight the project uses. Two or more means per-weight fallbacks. */
  instances?: WeightedMetrics[];
  /** The size-adjust spread at each of those weights. */
  weightSpread?: WeightSpread[];
  horizontal?: HorizontalCompensationResult;
  error?: string;
  downloadResult?: FontDownloadResult;
}

/**
 * Download every declared font and measure it against the category's platform stack.
 *
 * Sequential on purpose: each face carries its own `sourceFile`, which is what
 * relative `url()` values resolve against.
 */
export async function processFontFaces(
  fontFaces: ParsedFontFace[],
  cssDir: string,
  category: FontCategory,
  usedWeights: number[] = [],
  staticDir?: string
): Promise<ProcessedFont[]> {
  const results: ProcessedFont[] = [];

  // Process each font face
  for (const face of fontFaces) {
    // Kept outside the try so a failure can still report which path was tried.
    let resolvedUrl = '';

    try {
      // Step 1a: Extract the best src URL
      const bestSrcUrl = selectBestFontUrl(face.src);
      if (!bestSrcUrl) {
        throw new Error('No valid font URL found in src');
      }

      // Step 1b: Resolve font URL with enhanced resolution
      if (bestSrcUrl.startsWith('http://') || bestSrcUrl.startsWith('https://')) {
        resolvedUrl = bestSrcUrl;
      } else if (bestSrcUrl.startsWith('data:')) {
        throw new Error('Data URLs are not supported for font downloading');
      } else {
        // Use enhanced resolution with auto-detection
        resolvedUrl = resolveFontUrlEnhanced(bestSrcUrl, {
          cssFilePath: face.sourceFile,
          staticDir,
        });
      }

      // Step 1c: Download the font file
      const downloadResult = await downloadFont(resolvedUrl);

      // Step 1d: Extract metrics using @capsizecss/unpack
      const metricsResult = await extractMetrics(downloadResult.buffer);

      // Step 1e: Calculate vertical overrides against every platform font in the
      // stack, minus the webfont's own family — a font is never its own fallback.
      const platformFonts = getFallbackStack(category, face.fontFamily);
      const platformOverrides = platformFonts.map((platformFont) => ({
        platformFont: platformFont.familyName,
        overrides: calculateVerticalOverrides(metricsResult.metrics, platformFont),
      }));

      // Step 1e2: A variable file gets measured again at every weight the
      // project renders. Without this, one size-adjust covers 100 through 900,
      // though bold is measurably wider than regular.
      const variable = await openVariableFont(downloadResult.buffer, metricsResult.metrics);
      const weights = variable ? selectWeights(variable.axis, face.fontWeightRange, usedWeights) : [];
      const instances =
        variable && weights.length > 0
          ? weights.map((weight) => ({ weight, metrics: variable.metricsForWeight(weight) }))
          : undefined;

      const weightSpread = instances?.map(({ weight, metrics }) => {
        const values = platformFonts.map((platformFont) =>
          Number.parseFloat(calculateVerticalOverrides(metrics, platformFont).sizeAdjust)
        );
        return { weight, low: Math.min(...values), high: Math.max(...values) };
      });

      // Step 1f: Calculate horizontal compensation (diagnostic only). The last
      // font in a stack is the one every machine has, which makes it the honest
      // reference for a single-number width comparison.
      const referenceFont = platformFonts[platformFonts.length - 1];
      const horizontal = referenceFont
        ? calculateHorizontalCompensation(
            metricsResult.metrics,
            referenceFont,
            referenceFont.familyName,
            face.fontFamily
          )
        : undefined;

      results.push({
        fontFamily: face.fontFamily,
        fontWeight: face.fontWeight,
        fontStyle: face.fontStyle,
        srcUrl: bestSrcUrl,
        resolvedUrl,
        sourceFile: face.sourceFile,
        metrics: metricsResult.metrics,
        platformOverrides,
        weightAxis: variable?.axis,
        instances,
        weightSpread,
        horizontal,
        downloadResult,
      });

    } catch (error) {
      results.push({
        fontFamily: face.fontFamily,
        fontWeight: face.fontWeight,
        fontStyle: face.fontStyle,
        srcUrl: face.src[0] || '',
        resolvedUrl,
        sourceFile: face.sourceFile,
        error: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  }

  return results;
}

/**
 * Narrow the weights a face needs a fallback for.
 *
 * Two things bound the set: the axis the file can actually reach, and the
 * `font-weight` descriptor of the `@font-face` that declares it. A weight the
 * project never renders gets no face, and a face covering a single weight gets
 * none either — there is nothing to vary.
 */
function selectWeights(
  axis: WeightAxis,
  declared: FontWeightRange,
  usedWeights: number[]
): number[] {
  const min = Math.max(axis.min, declared.min);
  const max = Math.min(axis.max, declared.max);
  if (min >= max) {
    return [];
  }
  return usedWeights.filter((weight) => weight >= min && weight <= max);
}

/**
 * Describe the size-adjust spread across a font's platform stack.
 *
 * A single number would hide the point: the same webfont needs a different
 * adjustment depending on which font the visitor's machine falls back to, and —
 * for a variable font — on which weight the text is set in.
 */
export function formatSizeAdjustRange(font: ProcessedFont): string | undefined {
  if (!font.platformOverrides || font.platformOverrides.length === 0) {
    return undefined;
  }

  const count = font.platformOverrides.length;

  if (font.weightSpread && font.weightSpread.length > 1) {
    const low = Math.min(...font.weightSpread.map((entry) => entry.low));
    const high = Math.max(...font.weightSpread.map((entry) => entry.high));
    const weights = font.weightSpread.map((entry) => entry.weight).join(', ');
    const noun = count === 1 ? 'platform font' : 'platform fonts';
    return `${low.toFixed(2)}%–${high.toFixed(2)}% across ${count} ${noun} at weights ${weights}`;
  }

  const values = font.platformOverrides.map((entry) => Number.parseFloat(entry.overrides.sizeAdjust));
  const low = Math.min(...values);
  const high = Math.max(...values);

  if (count === 1) {
    return `${low.toFixed(2)}% against ${font.platformOverrides[0].platformFont}`;
  }
  return `${low.toFixed(2)}%–${high.toFixed(2)}% across ${count} platform fonts`;
}
