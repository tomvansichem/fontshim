import path from 'path';

/**
 * A path the user recognises: relative to the cwd when that is shorter,
 * absolute otherwise. Strips a `file://` prefix first, since URLs and local
 * paths both end up here (a resolved font source is a bare path; a failed
 * one may still carry the `file://` it was read as).
 */
export function toDisplayPath(location: string): string {
  const bare = location.startsWith('file://') ? location.slice('file://'.length) : location;
  const relative = path.relative(process.cwd(), bare);
  return !relative || relative.startsWith('..') ? bare : relative;
}
