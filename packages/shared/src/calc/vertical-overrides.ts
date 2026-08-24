import type { FontMetrics } from '../fonts/extract-metrics';
import { getArialMetrics } from '../constants/fallback-fonts';

export interface FallbackFontMetrics {
  ascent: number;
  descent: number;
  lineGap: number;
  unitsPerEm: number;
  xWidthAvg: number;
}

export interface VerticalOverrideResult {
  sizeAdjust: string;
  ascentOverride: string;
  descentOverride: string;
  lineGapOverride: string;
}

/**
 * Calculate vertical overrides for a webfont compared to a fallback font
 * Formulas:
 * - sizeAdjust = (webFont.xWidthAvg / webFont.unitsPerEm) / (fallback.xWidthAvg / fallback.unitsPerEm)
 * - ascentOverride = (webFont.ascent / webFont.unitsPerEm) / sizeAdjust * 100
 * - descentOverride = |webFont.descent| / webFont.unitsPerEm / sizeAdjust * 100
 * - lineGapOverride = webFont.lineGap / webFont.unitsPerEm / sizeAdjust * 100
 * 
 * Returns all values as formatted percentages (e.g. "90.20%")
 */
export function calculateVerticalOverrides(
  webFontMetrics: FontMetrics,
  fallbackMetrics: FallbackFontMetrics = getArialMetrics()
): VerticalOverrideResult {
  // Calculate size adjust based on average character width
  // Normalize to em units first: xWidthAvg / unitsPerEm
  const webFontEmWidth = webFontMetrics.xWidthAvg / webFontMetrics.unitsPerEm;
  const fallbackEmWidth = fallbackMetrics.xWidthAvg / fallbackMetrics.unitsPerEm;
  const sizeAdjust = webFontEmWidth / fallbackEmWidth;

  // Convert to normalized values (0-1 range) then adjust for sizeAdjust
  const ascentNormalized = webFontMetrics.ascent / webFontMetrics.unitsPerEm;
  const descentNormalized = Math.abs(webFontMetrics.descent) / webFontMetrics.unitsPerEm;
  const lineGapNormalized = webFontMetrics.lineGap / webFontMetrics.unitsPerEm;

  // Apply size adjustment and convert to percentages
  const ascentOverride = (ascentNormalized / sizeAdjust) * 100;
  const descentOverride = (descentNormalized / sizeAdjust) * 100;
  const lineGapOverride = (lineGapNormalized / sizeAdjust) * 100;

  return {
    sizeAdjust: `${(sizeAdjust * 100).toFixed(2)}%`,
    ascentOverride: `${ascentOverride.toFixed(2)}%`,
    descentOverride: `${descentOverride.toFixed(2)}%`,
    lineGapOverride: `${lineGapOverride.toFixed(2)}%`,
  };
}