import { resolveUrl } from '../fonts/resolve-url';

export interface CSSFetchResult {
  css: string;
  cssFilesFound: number;
}

export interface FetchOptions {
  timeout?: number;
  maxConcurrent?: number;
  maxImportDepth?: number;
}

/**
 * Extract all CSS from HTML content
 */
export async function fetchCSSFromHTML(
  html: string,
  baseUrl: string,
  options: FetchOptions = {}
): Promise<CSSFetchResult> {
  const {
    timeout = 5000,
    maxConcurrent = 10,
    maxImportDepth = 2
  } = options;

  // Extract inline styles
  const inlineCSS = extractInlineCSS(html);
  
  // Extract external stylesheet URLs
  const externalUrls = extractExternalStylesheetURLs(html, baseUrl);
  
  // Fetch external CSS files
  const externalCSS = await fetchExternalCSS(externalUrls, {
    timeout,
    maxConcurrent,
    maxImportDepth,
    baseUrl
  });
  
  // Combine all CSS
  const combinedCSS = inlineCSS + '\n' + externalCSS;
  
  return {
    css: combinedCSS.trim(),
    cssFilesFound: externalUrls.length
  };
}

/**
 * Extract inline <style> blocks from HTML
 */
function extractInlineCSS(html: string): string {
  const styleRegex = /<style[^>]*>([\s\S]*?)<\/style>/gi;
  const inlineStyles: string[] = [];
  let match;
  
  while ((match = styleRegex.exec(html)) !== null) {
    inlineStyles.push(match[1].trim());
  }
  
  return inlineStyles.join('\n');
}

/**
 * Extract external stylesheet URLs from HTML
 */
function extractExternalStylesheetURLs(html: string, baseUrl: string): string[] {
  const linkRegex = /<link[^>]*rel\s*=\s*["']stylesheet["'][^>]*href\s*=\s*["']([^"']+)["'][^>]*>/gi;
  const urls: string[] = [];
  let match;
  
  while ((match = linkRegex.exec(html)) !== null) {
    const url = match[1];
    const absoluteUrl = resolveURL(url, baseUrl);
    urls.push(absoluteUrl);
  }
  
  return urls;
}

/**
 * Resolve relative URL to absolute URL
 */
function resolveURL(url: string, baseUrl: string): string {
  return resolveUrl(url, baseUrl);
}

/**
 * Fetch external CSS files with parallel requests
 */
async function fetchExternalCSS(
  urls: string[],
  options: {
    timeout: number;
    maxConcurrent: number;
    maxImportDepth: number;
    baseUrl: string;
  }
): Promise<string> {
  if (urls.length === 0) {
    return '';
  }
  
  const visited = new Set<string>();
  const cssResults: string[] = [];
  
  // Process URLs in batches
  for (let i = 0; i < urls.length; i += options.maxConcurrent) {
    const batch = urls.slice(i, i + options.maxConcurrent);
    const promises = batch.map(url =>
       fetchCSSWithTimeout(url, options.timeout, visited, {
        baseUrl: options.baseUrl,
        currentDepth: 0
      })
    );
    
    const results = await Promise.allSettled(promises);
    
    for (const result of results) {
      if (result.status === 'fulfilled') {
        cssResults.push(result.value);
      }
    }
  }
  
  // Process imports recursively
  const importedCSS = await processCSSImports(
    cssResults.join('\n'),
    options.baseUrl,
    visited,
    options.maxImportDepth
  );
  
  return importedCSS;
}

/**
 * Fetch CSS with timeout
 */
async function fetchCSSWithTimeout(
  url: string,
  timeout: number,
  visited: Set<string>,
  options: {
    baseUrl: string;
    currentDepth: number;
  }
): Promise<string> {
  if (visited.has(url)) {
    return '';
  }
  visited.add(url);
  
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeout);
  
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      }
    });
    
    clearTimeout(timeoutId);
    
    if (!response.ok) {
      return '';
    }
    
    const contentType = response.headers.get('content-type') || '';
    if (!contentType.includes('text/css')) {
      return '';
    }
    
    return await response.text();
  } catch {
    return '';
  }
}

/**
 * Process @import statements in CSS recursively
 */
async function processCSSImports(
  css: string,
  baseUrl: string,
  visited: Set<string>,
  maxDepth: number,
  currentDepth = 0
): Promise<string> {
  if (currentDepth >= maxDepth) {
    return css;
  }
  
  const importRegex = /@import\s+(?:url\()?\s*["']([^"']+)["']\s*(?:\))?[^;]*;/gi;
  const imports: Array<{ url: string; match: string }> = [];
  let match;
  
  // Find all imports
  while ((match = importRegex.exec(css)) !== null) {
    const importUrl = resolveURL(match[1], baseUrl);
    imports.push({ url: importUrl, match: match[0] });
  }
  
  // Remove imports from original CSS
  let cleanedCSS = css;
  for (const imp of imports) {
    cleanedCSS = cleanedCSS.replace(imp.match, '');
  }
  
  // Fetch imported CSS files
  const importedCSSPromises = imports.map(imp =>
    fetchCSSWithTimeout(imp.url, 5000, visited, {
      baseUrl,
      currentDepth: currentDepth + 1
    })
  );
  
  const importedCSSResults = await Promise.allSettled(importedCSSPromises);
  
  let importedCSS = '';
  for (const result of importedCSSResults) {
    if (result.status === 'fulfilled' && result.value) {
      // Recursively process imports in the fetched CSS
      const processed = await processCSSImports(
        result.value,
        baseUrl,
        visited,
        maxDepth,
        currentDepth + 1
      );
      importedCSS += processed + '\n';
    }
  }
  
  return importedCSS + cleanedCSS;
}