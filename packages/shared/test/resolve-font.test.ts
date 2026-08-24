import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';

import { resolveFontUrlEnhanced } from '../src/fonts/resolve-font-enhanced.ts';

/**
 * Relative `url()` values resolve against the stylesheet that declared them —
 * never against the process's working directory. Getting this wrong made the
 * CLI unable to find a font sitting next to its own CSS file, which is the
 * single most common local layout there is.
 */

const STYLESHEET = '/project/src/styles/fonts.css';

describe('relative paths resolve against the stylesheet', () => {
  const cases: Array<[label: string, url: string, expected: string]> = [
    ['explicit ./', './fonts/x.woff2', '/project/src/styles/fonts/x.woff2'],
    ['bare path', 'fonts/x.woff2', '/project/src/styles/fonts/x.woff2'],
    ['parent traversal', '../assets/x.woff2', '/project/src/assets/x.woff2'],
    ['sibling file', 'x.woff2', '/project/src/styles/x.woff2'],
    ['cache-busting query', './fonts/x.woff2?v=2', '/project/src/styles/fonts/x.woff2'],
    ['fragment', './fonts/x.woff2#iefix', '/project/src/styles/fonts/x.woff2'],
  ];

  for (const [label, url, expected] of cases) {
    test(label, () => {
      const resolved = resolveFontUrlEnhanced(url, { cssFilePath: STYLESHEET });
      assert.equal(resolved, `file://${expected}`);
    });
  }

  test('the stylesheet wins over the working directory', () => {
    const resolved = resolveFontUrlEnhanced('./fonts/x.woff2', { cssFilePath: STYLESHEET });
    assert.ok(
      !resolved.includes(process.cwd()),
      `resolved against the cwd instead of the stylesheet: ${resolved}`
    );
  });
});

describe('other url shapes are untouched', () => {
  test('http(s) urls pass through with their query intact', () => {
    const url = 'https://fonts.example.com/x.woff2?v=2';
    assert.equal(resolveFontUrlEnhanced(url, { cssFilePath: STYLESHEET }), url);
  });

  test('data urls are rejected', () => {
    assert.throws(
      () => resolveFontUrlEnhanced('data:font/woff2;base64,AAA', { cssFilePath: STYLESHEET }),
      /Data URLs are not supported/
    );
  });

  test('root-relative paths use the static dir, query stripped', () => {
    const resolved = resolveFontUrlEnhanced('/fonts/x.woff2?v=2', {
      cssFilePath: STYLESHEET,
      staticDir: '/project/public',
    });
    assert.equal(resolved, 'file:///project/public/fonts/x.woff2');
  });
});

describe('without any stylesheet context', () => {
  test('falls back to the working directory', () => {
    const resolved = resolveFontUrlEnhanced('./fonts/x.woff2');
    assert.equal(resolved, `file://${path.resolve(process.cwd(), 'fonts/x.woff2')}`);
  });
});
