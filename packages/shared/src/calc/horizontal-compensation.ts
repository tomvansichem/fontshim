import type { FontMetrics } from '../fonts/extract-metrics';
import type { FallbackFontMetrics } from './vertical-overrides';
import { getArialMetrics } from '../constants/fallback-fonts';

export interface HorizontalCompensationResult {
  widthRatio: number;
  widthDiff: number;
  widthDifference: string;
  viable: boolean;
  explanation: string;
  percentDifference: string;
  direction: string;
}

/**
 * Calculate horizontal compensation for a webfont compared to a fallback font
 * Formulas:
 * - widthRatio = (webFont.xWidthAvg / webFont.unitsPerEm) / (fallback.xWidthAvg / fallback.unitsPerEm)
 * - widthDiff = (webFont.xWidthAvg / webFont.unitsPerEm) - (fallback.xWidthAvg / fallback.unitsPerEm)
 * - viable = true (handled via size-adjust natively)
 * 
 * Returns width difference in em units, viable status, and explanation
 */
export function calculateHorizontalCompensation(
  webFontMetrics: FontMetrics,
  fallbackMetrics: FallbackFontMetrics = getArialMetrics(),
  fallbackFontName: string = 'Arial',
  webFontFamily: string = 'WebFont'
): HorizontalCompensationResult {
  // Calculate width ratio and difference in em units
  const webFontEmWidth = webFontMetrics.xWidthAvg / webFontMetrics.unitsPerEm;
  const fallbackEmWidth = fallbackMetrics.xWidthAvg / fallbackMetrics.unitsPerEm;
  const widthRatio = webFontEmWidth / fallbackEmWidth;
  const widthDiff = webFontEmWidth - fallbackEmWidth;
  const viable = true;

  // Generate explanation and metrics
  const percentDifferenceNum = Math.abs((widthRatio - 1) * 100);
  const percentDifference = percentDifferenceNum.toFixed(1);
  const sizeAdjustPercent = (widthRatio * 100).toFixed(2) + '%';
  
  let explanation: string;
  let direction: string;

  // Stated from the webfont's side, which is the direction the ratio actually
  // measures: widthRatio is webFont / fallback, so (ratio - 1) is how much
  // wider the webfont is. Phrasing it the other way round needs 1 - 1/ratio,
  // and mixing the two is how this comment used to report the wrong number.
  if (widthDiff > 0) {
    direction = 'wider';
    explanation = `${webFontFamily} is ${percentDifference}% wider than ${fallbackFontName}. size-adjust: ${sizeAdjustPercent} on the fallback @font-face handles this scaling natively, without element-level letter-spacing.`;
  } else if (widthDiff < 0) {
    direction = 'narrower';
    explanation = `${webFontFamily} is ${percentDifference}% narrower than ${fallbackFontName}. size-adjust: ${sizeAdjustPercent} on the fallback @font-face handles this scaling natively, without element-level letter-spacing.`;
  } else {
    direction = 'the same width as';
    explanation = `${webFontFamily} is the same width as ${fallbackFontName}. size-adjust: ${sizeAdjustPercent} on the fallback @font-face handles this scaling natively, without element-level letter-spacing.`;
  }

  return {
    widthRatio,
    widthDiff,
    widthDifference: `${widthDiff.toFixed(4)}em`,
    viable,
    explanation,
    percentDifference,
    direction,
  };
}