import fs from 'fs';
import path from 'path';
import { parseFontFaces, collectFontWeights } from '@fontshim/shared';
import type { FontFaceDeclaration } from '@fontshim/shared';

/** A parsed `@font-face`, plus the stylesheet its `url()` values resolve against. */
export interface ParsedFontFace extends FontFaceDeclaration {
  sourceFile: string;
}

export interface ScanResult {
  files: string[];
  totalCss: string;
  fontFaces: ParsedFontFace[];
  /** Every absolute `font-weight` the ordinary rules ask for, ascending. */
  fontWeights: number[];
}

/**
 * Scan a directory for CSS files, extract content and @font-face declarations
 */
export async function scanCssDirectory(dirPath: string): Promise<ScanResult> {
  // Resolve absolute path
  const absolutePath = path.resolve(dirPath);
  
  // Check if directory exists
  if (!fs.existsSync(absolutePath)) {
    throw new Error(`Directory not found: ${absolutePath}`);
  }
  
  // Get all CSS files recursively
  const cssFiles = getAllCssFiles(absolutePath);
  
  // Read and combine CSS content
  let totalCss = '';
  const files: string[] = [];
  const fontFaces: ParsedFontFace[] = [];
  const fontWeights = new Set<number>();
  
  for (const file of cssFiles) {
    try {
      const content = fs.readFileSync(file, 'utf-8');
      totalCss += content + '\n';
      const relativePath = path.relative(absolutePath, file);
      files.push(relativePath);
      
      // Which weights the project renders — the set a variable font needs a
      // fallback face for.
      for (const weight of collectFontWeights(content)) {
        fontWeights.add(weight);
      }

      // Parse font faces from this file
      const parseResult = parseFontFaces(content);
      // Add source file information to each font face
      for (const face of parseResult.fontFaces) {
        fontFaces.push({
          ...face,
          sourceFile: file,
        });
      }
    } catch (error) {
      console.warn(`Failed to read file ${file}:`, error);
    }
  }
  
  return {
    files,
    totalCss,
    fontFaces,
    fontWeights: [...fontWeights].sort((first, second) => first - second),
  };
}

/** Directories that never hold a project's own CSS, and are expensive to walk into. */
export const EXCLUDED_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  '.astro',
  '.next',
  '.output',
  '.vercel',
  '.netlify',
  'coverage',
]);

/**
 * Recursively find all CSS files in a directory
 */
function getAllCssFiles(dirPath: string): string[] {
  const cssFiles: string[] = [];

  function walk(currentPath: string) {
    try {
      const items = fs.readdirSync(currentPath, { withFileTypes: true });

      for (const item of items) {
        if (item.isDirectory() && EXCLUDED_DIRS.has(item.name)) {
          continue;
        }

        const fullPath = path.join(currentPath, item.name);

        if (item.isDirectory()) {
          walk(fullPath);
        } else if (item.isFile() && item.name.endsWith('.css')) {
          cssFiles.push(fullPath);
        }
      }
    } catch (error) {
      console.warn(`Failed to read directory ${currentPath}:`, error);
    }
  }

  walk(dirPath);
  return cssFiles;
}