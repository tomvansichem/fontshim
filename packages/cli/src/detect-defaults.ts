import fs from 'fs';
import path from 'path';
import type { FontCategory } from '@fontshim/shared';
import { EXCLUDED_DIRS } from './scan-css';

/** Conventional homes for a project's CSS, most likely first. */
const CSS_DIR_CANDIDATES = [
  'src/styles',
  'src/css',
  'styles',
  'css',
  'src/assets/css',
  'assets/css',
  'src/assets/styles',
  'assets/styles',
  'public/css',
  'src',
];

/**
 * Whether a directory holds at least one `.css` file, anywhere below it.
 * Stops at the first match — this only needs a yes/no, not a full scan.
 */
function containsCssFile(dir: string): boolean {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return false;
  }

  for (const entry of entries) {
    if (entry.isFile() && entry.name.endsWith('.css')) {
      return true;
    }
    if (entry.isDirectory() && !EXCLUDED_DIRS.has(entry.name)) {
      if (containsCssFile(path.join(dir, entry.name))) {
        return true;
      }
    }
  }
  return false;
}

/**
 * The most likely place a project keeps its CSS, so the first prompt has a
 * real guess instead of a generic default. A candidate only counts if it
 * actually contains a `.css` file — `src/` existing proves nothing on its
 * own (it might be pure TypeScript, as it is in this very repo).
 *
 * Falls back to `root` itself, spelled out as an absolute path with a
 * trailing separator, when nothing conventional pans out — not `.`. Clack's
 * `path()` prompt resolves its starting text through `path.join()`, which
 * strips a leading `./`, so a bare `.` matches nothing when the prompt goes
 * looking for children and traps the user at "No matches found".
 */
export function suggestCssDir(root: string): string {
  for (const candidate of CSS_DIR_CANDIDATES) {
    const candidatePath = path.join(root, candidate);
    if (fs.existsSync(candidatePath) && fs.statSync(candidatePath).isDirectory() && containsCssFile(candidatePath)) {
      return candidate;
    }
  }
  return path.resolve(root) + path.sep;
}

const MONOSPACE_KEYWORDS = ['mono', 'code', 'console', 'terminal', 'courier', 'consolas'];
const SERIF_KEYWORDS = [
  'georgia',
  'times',
  'playfair',
  'merriweather',
  'garamond',
  'baskerville',
  'lora',
  'minion',
  'caslon',
];

/**
 * A best guess at the typeface category from the `font-family` names already
 * found in the project's CSS. Sans-serif is the fallback: it is both the most
 * common category and `createFontStack()`'s own default.
 */
export function suggestCategory(fontFamilies: string[]): FontCategory {
  const names = fontFamilies.map((family) => family.toLowerCase());
  const isSerif = (name: string) =>
    (name.includes('serif') && !name.includes('sans-serif')) ||
    SERIF_KEYWORDS.some((keyword) => name.includes(keyword));

  if (names.some((name) => MONOSPACE_KEYWORDS.some((keyword) => name.includes(keyword)))) {
    return 'monospace';
  }
  if (names.some(isSerif)) {
    return 'serif';
  }
  return 'sans-serif';
}
