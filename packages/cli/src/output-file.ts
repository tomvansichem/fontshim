import fs from 'fs';
import path from 'path';
import { FONTSHIM_FILE_MARKER } from '@fontshim/shared';

/** How many bytes of an existing file to read when looking for FontShim's marker. */
const MARKER_SEARCH_BYTES = 512;

export type OutputTarget =
  /** Nothing is there; writing is uneventful. */
  | { kind: 'free'; absolutePath: string }
  /** A previous run's output. Replacing it is the normal case. */
  | { kind: 'previous-run'; absolutePath: string }
  /** Something FontShim did not write. Never replaced without being asked. */
  | { kind: 'occupied'; absolutePath: string; reason: 'directory' | 'not-ours' };

/**
 * Work out what is already at the output path.
 *
 * A single mistyped `--output-file` should not be able to destroy someone's
 * stylesheet, so the only file FontShim replaces on its own authority is one
 * carrying its own header.
 */
export function inspectOutputPath(outputFile: string): OutputTarget {
  const absolutePath = path.resolve(process.cwd(), outputFile);

  if (!fs.existsSync(absolutePath)) {
    return { kind: 'free', absolutePath };
  }

  if (fs.statSync(absolutePath).isDirectory()) {
    return { kind: 'occupied', absolutePath, reason: 'directory' };
  }

  const handle = fs.openSync(absolutePath, 'r');
  try {
    const buffer = Buffer.alloc(MARKER_SEARCH_BYTES);
    const read = fs.readSync(handle, buffer, 0, MARKER_SEARCH_BYTES, 0);
    const head = buffer.subarray(0, read).toString('utf-8');
    if (head.includes(FONTSHIM_FILE_MARKER)) {
      return { kind: 'previous-run', absolutePath };
    }
  } finally {
    fs.closeSync(handle);
  }

  return { kind: 'occupied', absolutePath, reason: 'not-ours' };
}

/**
 * Write the generated CSS, creating the parent directory if it is missing.
 *
 * @throws with a readable message when the file system refuses.
 */
export function writeCssFile(absolutePath: string, contents: string): void {
  try {
    fs.mkdirSync(path.dirname(absolutePath), { recursive: true });
    fs.writeFileSync(absolutePath, contents, 'utf-8');
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === 'EACCES' || code === 'EPERM') {
      throw new Error(`No permission to write ${absolutePath}.`);
    }
    if (code === 'ENOSPC') {
      throw new Error(`No space left to write ${absolutePath}.`);
    }
    throw new Error(`Could not write ${absolutePath}: ${(error as Error).message}`);
  }
}
