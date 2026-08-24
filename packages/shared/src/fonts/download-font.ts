import { Buffer } from 'node:buffer';
import fs from 'fs';
import path from 'path';
import { resolveUrl } from './resolve-url';

export interface FontDownloadResult {
  buffer: Buffer;
  format: FontFormat;
  size: number;
  url: string;
}

export type FontFormat = 'woff2' | 'woff' | 'ttf' | 'otf' | 'unknown';

/**
 * Download a font file from a URL or read from local filesystem
 */
export async function downloadFont(
  url: string,
  timeoutMs = 10000,
  maxSizeBytes = 10 * 1024 * 1024 // 10MB
): Promise<FontDownloadResult> {
  // Check if URL is remote (http/https) or local
  if (url.startsWith('http://') || url.startsWith('https://')) {
    return downloadFontFromRemote(url, timeoutMs, maxSizeBytes);
  } else {
    return readFontFromFileSystem(url, maxSizeBytes);
  }
}

/**
 * Download a font file from a remote URL with timeout and size validation
 */
async function downloadFontFromRemote(
  url: string,
  timeoutMs: number,
  maxSizeBytes: number
): Promise<FontDownloadResult> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      },
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }

    const contentType = response.headers.get('content-type') || '';
    const contentLength = response.headers.get('content-length');
    
    if (contentLength) {
      const size = parseInt(contentLength, 10);
      if (size > maxSizeBytes) {
        throw new Error(`Font file too large: ${size} bytes (max ${maxSizeBytes})`);
      }
    }

    const arrayBuffer = await response.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const size = buffer.length;

    if (size > maxSizeBytes) {
      throw new Error(`Font file too large: ${size} bytes (max ${maxSizeBytes})`);
    }

    const format = detectFontFormat(buffer);

    return {
      buffer,
      format,
      size,
      url,
    };
  } catch (error) {
    clearTimeout(timeoutId);
    throw error;
  }
}

/**
 * Read a font file from the local filesystem
 */
async function readFontFromFileSystem(
  filePath: string,
  maxSizeBytes: number
): Promise<FontDownloadResult> {
  try {
    // Strip file:// protocol if present
    let actualPath = filePath;
    if (filePath.startsWith('file://')) {
      actualPath = filePath.slice(7);
    }
    
    // Normalize path (remove . and .. segments)
    actualPath = path.normalize(actualPath);
    
    // Check if file exists
    if (!fs.existsSync(actualPath)) {
      throw new Error(`Font file not found: ${actualPath}`);
    }

    // Read file stats to check size
    const stats = fs.statSync(actualPath);
    const size = stats.size;

    if (size > maxSizeBytes) {
      throw new Error(`Font file too large: ${size} bytes (max ${maxSizeBytes})`);
    }

    // Read file content
    const buffer = fs.readFileSync(actualPath);
    
    // Validate it's a font file by checking magic bytes
    const format = detectFontFormat(buffer);
    if (format === 'unknown') {
      throw new Error(`Invalid font file: ${actualPath} (unknown format)`);
    }

    return {
      buffer,
      format,
      size,
      url: filePath,
    };
  } catch (error) {
    if (error instanceof Error) {
      throw error;
    }
    throw new Error(`Failed to read font file: ${filePath}`);
  }
}

/**
 * Detect font format from magic bytes
 */
export function detectFontFormat(buffer: Buffer): FontFormat {
  if (buffer.length < 4) {
    return 'unknown';
  }

  // Check WOFF2: "wOF2" (0x774F4632)
  if (buffer.readUInt32BE(0) === 0x774F4632) {
    return 'woff2';
  }

  // Check WOFF: "wOFF" (0x774F4646)
  if (buffer.readUInt32BE(0) === 0x774F4646) {
    return 'woff';
  }

  // Check TrueType: 0x00010000
  if (buffer.readUInt32BE(0) === 0x00010000) {
    return 'ttf';
  }

  // Check OpenType (CFF): "OTTO" (0x4F54544F)
  if (buffer.readUInt32BE(0) === 0x4F54544F) {
    return 'otf';
  }

  return 'unknown';
}

/**
 * Select the best font URL from an array of src URLs
 * Prefers woff2 > woff > ttf/otf
 */
export function selectBestFontUrl(srcUrls: string[]): string | null {
  if (srcUrls.length === 0) {
    return null;
  }

  // Filter out empty strings
  const nonEmptyUrls = srcUrls.filter(url => url.trim() !== '');
  if (nonEmptyUrls.length === 0) {
    return null;
  }

  // Group URLs by format
  const woff2Urls = nonEmptyUrls.filter(url => /\.woff2(\?|$)/i.test(url));
  const woffUrls = nonEmptyUrls.filter(url => /\.woff(\?|$)/i.test(url));
  const ttfUrls = nonEmptyUrls.filter(url => /\.ttf(\?|$)/i.test(url));
  const otfUrls = nonEmptyUrls.filter(url => /\.otf(\?|$)/i.test(url));

  // Prefer woff2, then woff, then ttf/otf
  if (woff2Urls.length > 0) {
    return woff2Urls[0];
  }
  if (woffUrls.length > 0) {
    return woffUrls[0];
  }
  if (ttfUrls.length > 0) {
    return ttfUrls[0];
  }
  if (otfUrls.length > 0) {
    return otfUrls[0];
  }

  // If no extension hints, return the first URL
  return nonEmptyUrls[0];
}

/**
 * Resolve a relative font URL against a base URL
 */
export function resolveFontUrl(fontUrl: string, baseUrl: string): string {
  return resolveUrl(fontUrl, baseUrl);
}