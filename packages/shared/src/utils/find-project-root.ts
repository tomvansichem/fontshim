import fs from 'fs';
import path from 'path';

/**
 * Walk up directories from startDir to find project root markers
 */
export function findProjectRoot(startDir: string): string | null {
  let currentDir = path.resolve(startDir);
  
  // Walk up until we hit the filesystem root
  while (currentDir !== path.dirname(currentDir)) {
    // Check for common project markers
    const hasPackageJson = fs.existsSync(path.join(currentDir, 'package.json'));
    const hasGitDir = fs.existsSync(path.join(currentDir, '.git'));
    const hasNodeModules = fs.existsSync(path.join(currentDir, 'node_modules'));
    const hasAstroConfig = fs.existsSync(path.join(currentDir, 'astro.config.mjs')) ||
                           fs.existsSync(path.join(currentDir, 'astro.config.js')) ||
                           fs.existsSync(path.join(currentDir, 'astro.config.ts'));
    
    // If we find any project marker, this is likely the project root
    if (hasPackageJson || hasGitDir || hasNodeModules || hasAstroConfig) {
      return currentDir;
    }
    
    // Move up one directory
    const parentDir = path.dirname(currentDir);
    if (parentDir === currentDir) {
      break; // Reached filesystem root
    }
    currentDir = parentDir;
  }
  
  return null;
}

/**
 * Search for a font file by filename in the project directory
 * Excludes node_modules and .git directories
 */
export function findFontFileByFilename(projectRoot: string, filename: string): string | null {
  try {
    // Use execSync for cross-platform find-like search
    const { execSync } = require('child_process');
    
    // Build find command
    const command = `find "${projectRoot}" -name "${filename}" -not -path "*/node_modules/*" -not -path "*/.git/*" 2>/dev/null | head -1`;
    
    const result = execSync(command, { encoding: 'utf8' }).trim();
    return result || null;
  } catch (error) {
    // Fall back to manual search if execSync fails or no matches
    return findFontFileManually(projectRoot, filename);
  }
}

/**
 * Manual recursive search fallback when execSync is not available
 */
function findFontFileManually(rootDir: string, filename: string): string | null {
  try {
    const files = findAllFiles(rootDir, filename);
    return files.length > 0 ? files[0] : null;
  } catch (error) {
    return null;
  }
}

/**
 * Recursively find all files matching a filename
 */
function findAllFiles(dir: string, targetFilename: string, results: string[] = []): string[] {
  try {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      
      // Skip node_modules and .git
      if (entry.name === 'node_modules' || entry.name === '.git') {
        continue;
      }
      
      if (entry.isDirectory()) {
        findAllFiles(fullPath, targetFilename, results);
      } else if (entry.name === targetFilename) {
        results.push(fullPath);
      }
    }
    
    return results;
  } catch (error) {
    return results;
  }
}