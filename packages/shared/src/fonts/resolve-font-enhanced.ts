import fs from 'fs';
import path from 'path';
import { findProjectRoot, findFontFileByFilename } from '../utils/find-project-root';
import { resolveFontUrl } from './download-font';

export interface FontResolutionOptions {
  /** Base URL for relative URL resolution */
  baseUrl?: string;
  /** Static directory override for root-relative paths */
  staticDir?: string;
  /** Absolute path of the stylesheet that declared the font. Relative `url()`
   *  values resolve against its directory, and root-relative ones use it as the
   *  starting point for project-root detection. */
  cssFilePath?: string;
}

/**
 * Strip a `?query` or `#fragment` from a path.
 *
 * CSS cache-busting writes `url('./fonts/x.woff2?v=2')`, but on disk the file
 * is still `x.woff2`. Only applied to local resolution — http(s) URLs keep
 * their query, because the server may well need it.
 */
function stripUrlSuffix(filePath: string): string {
  const cut = filePath.search(/[?#]/);
  return cut === -1 ? filePath : filePath.slice(0, cut);
}

/**
 * Enhanced font URL resolution with auto-detection fallback
 * Handles:
 * 1. Absolute URLs (http://, https://) - returned untouched
 * 2. Root-relative paths (starting with /) - static dir, then auto-detection
 * 3. Relative paths - resolved against the stylesheet that declared them
 * 4. Local file paths
 *
 * Note: local paths are returned as `file://` + the raw absolute path, not as
 * a properly encoded file URL. `readFontFromFileSystem` strips that prefix with
 * a plain slice and does no percent-decoding, so encoding the path here would
 * break every path containing a space.
 */
export function resolveFontUrlEnhanced(
  fontUrl: string,
  options: FontResolutionOptions = {}
): string {
  const { baseUrl = '', staticDir, cssFilePath } = options;

  // Handle absolute URLs
  if (fontUrl.startsWith('http://') || fontUrl.startsWith('https://')) {
    return fontUrl;
  }

  // Handle data URLs
  if (fontUrl.startsWith('data:')) {
    throw new Error('Data URLs are not supported for font downloading');
  }

  // Handle root-relative paths (starting with /)
  if (fontUrl.startsWith('/')) {
    const rootPath = stripUrlSuffix(fontUrl);

    // Option 1: Use static directory override if provided
    if (staticDir) {
      const staticDirPath = path.isAbsolute(staticDir) 
        ? staticDir 
        : path.resolve(process.cwd(), staticDir);
      
      const resolvedPath = path.join(staticDirPath, rootPath);
      return `file://${resolvedPath}`;
    }

    // Option 2: Auto-detect in project directory
    const filename = path.basename(rootPath); // e.g., "clash-display-light.woff2"
    
    // Determine project root
    let projectRoot: string | null = null;
    
    if (cssFilePath) {
      // Use CSS file location as starting point
      projectRoot = findProjectRoot(path.dirname(cssFilePath));
    }
    
    if (!projectRoot) {
      // Fall back to current working directory
      projectRoot = findProjectRoot(process.cwd());
    }

    if (projectRoot) {
      // Search for font file in project
      const foundPath = findFontFileByFilename(projectRoot, filename);
      
      if (foundPath) {
        console.warn(`⚠️  Auto-detected font file: ${filename} -> ${foundPath}`);
        return `file://${foundPath}`;
      }
    }

    // Option 3: Try relative to current working directory
    const cwdPath = path.join(process.cwd(), rootPath);
    if (fs.existsSync(cwdPath)) {
      console.warn(`⚠️  Found font at CWD-relative path: ${cwdPath}`);
      return `file://${cwdPath}`;
    }

    // If we reach here, we couldn't find the font
    throw new Error(`Root-relative font file not found: ${fontUrl}. Try using --static-dir flag.`);
  }

  // Handle relative paths — './fonts/x.woff2', 'fonts/x.woff2', '../x.woff2'.
  //
  // Per the CSS spec these resolve against the stylesheet that declared them,
  // never against the process's working directory. `cssFilePath` is that
  // stylesheet, so it wins: it is the most specific context we have, and the
  // web path never sets it.
  if (cssFilePath) {
    const relativePath = stripUrlSuffix(fontUrl);
    return `file://${path.resolve(path.dirname(cssFilePath), relativePath)}`;
  }

  // Web-side equivalent: resolve against the stylesheet's URL.
  if (baseUrl) {
    return resolveFontUrl(fontUrl, baseUrl);
  }

  // Last resort: no stylesheet context at all, so the working directory is the
  // only base left. Reaching here means the caller lost track of where the
  // declaration came from.
  const bare = stripUrlSuffix(fontUrl);
  return `file://${path.isAbsolute(bare) ? bare : path.resolve(process.cwd(), bare)}`;
}