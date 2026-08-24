import type { FontFaceDeclaration } from '../css/parse-fontface';
import type { FontMetrics } from './extract-metrics';
import { downloadFont, selectBestFontUrl, resolveFontUrl } from './download-font';
import { extractMetrics, validateMetrics } from './extract-metrics';

export interface EnhancedFontFace extends FontFaceDeclaration {
  metrics?: FontMetrics;
  selectedUrl?: string;
  downloadError?: string;
  format?: string;
  size?: number;
  familyName?: string;
}

export interface FontPipelineResult {
  fontFaces: EnhancedFontFace[];
  warnings: string[];
}

export interface FontProcessingOptions {
  timeoutMs?: number;
  maxSizeBytes?: number;
  maxConcurrentDownloads?: number;
  baseUrl: string;
}

/**
 * Process font faces: download fonts and extract metrics
 */
export async function processFontFaces(
  fontFaces: FontFaceDeclaration[],
  options: FontProcessingOptions
): Promise<FontPipelineResult> {
  const {
    timeoutMs = 10000,
    maxSizeBytes = 10 * 1024 * 1024,
    maxConcurrentDownloads = 5,
    baseUrl,
  } = options;

  const enhancedFontFaces: EnhancedFontFace[] = [];
  const warnings: string[] = [];

  // Process font faces in batches
  for (let i = 0; i < fontFaces.length; i += maxConcurrentDownloads) {
    const batch = fontFaces.slice(i, i + maxConcurrentDownloads);
    
    const promises = batch.map(fontFace =>
      processSingleFontFace(fontFace, {
        timeoutMs,
        maxSizeBytes,
        baseUrl,
      }).catch(error => ({
        fontFace,
        error: error instanceof Error ? error.message : 'Unknown error',
        selectedUrl: (error as any)?.selectedUrl || null,
      }))
    );

    const results = await Promise.allSettled(promises);

    for (const result of results) {
if (result.status === 'fulfilled') {
          const processed = result.value;
          if ('error' in processed) {
            // Handle error case
            enhancedFontFaces.push({
              ...processed.fontFace,
              selectedUrl: processed.selectedUrl || null,
              downloadError: processed.error,
            });
            warnings.push(`Failed to process font "${processed.fontFace.fontFamily}": ${processed.error}`);
          } else {
            // Success case
            enhancedFontFaces.push(processed);
          }
        }
    }
  }

  return {
    fontFaces: enhancedFontFaces,
    warnings,
  };
}

/**
 * Process a single font face
 */
async function processSingleFontFace(
  fontFace: FontFaceDeclaration,
  options: {
    timeoutMs: number;
    maxSizeBytes: number;
    baseUrl: string;
  }
): Promise<EnhancedFontFace> {
  const { timeoutMs, maxSizeBytes, baseUrl } = options;

  // Select the best URL from src array
  const selectedUrl = selectBestFontUrl(fontFace.src);
  if (!selectedUrl) {
    throw new Error('No valid font URLs found in src property');
  }

  // Resolve relative URL
  const resolvedUrl = resolveFontUrl(selectedUrl, baseUrl);

  try {
    // Download the font
    const downloadResult = await downloadFont(resolvedUrl, timeoutMs, maxSizeBytes);

    // Extract metrics
    const metricsResult = await extractMetrics(downloadResult.buffer);

    // Validate metrics
    if (!validateMetrics(metricsResult.metrics)) {
      throw new Error('Extracted font metrics failed validation');
    }

    return {
      ...fontFace,
      metrics: metricsResult.metrics,
      familyName: metricsResult.familyName,
      selectedUrl: resolvedUrl,
      format: downloadResult.format,
      size: downloadResult.size,
    };
  } catch (error) {
    // Re-throw with resolved URL info
    const enhancedError = new Error(error instanceof Error ? error.message : 'Unknown error');
    (enhancedError as any).selectedUrl = resolvedUrl;
    throw enhancedError;
  }
}

/**
 * Get summary statistics about processed fonts
 */
export function getFontProcessingStats(fontFaces: EnhancedFontFace[]) {
  const withMetrics = fontFaces.filter(f => f.metrics !== undefined);
  const withErrors = fontFaces.filter(f => f.downloadError !== undefined);
  const successful = withMetrics.length;
  const failed = withErrors.length;
  const totalSize = withMetrics.reduce((sum, f) => sum + (f.size || 0), 0);

  return {
    total: fontFaces.length,
    successful,
    failed,
    totalSize,
    successRate: fontFaces.length > 0 ? (successful / fontFaces.length) * 100 : 0,
  };
}