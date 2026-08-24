import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import { parseFontFaces } from '../src/css/parse-fontface.ts';

/**
 * A `src` value is a comma-separated list whose entries may themselves contain
 * commas — a data: URL always does. Splitting on every comma loses those
 * sources entirely, and a face with no source is indistinguishable from one
 * that never had a url() at all, so the CLI ends up explaining the wrong
 * problem. These cases pin the boundary between a separator and a value.
 */
describe('src parsing', () => {
  test('a plain url() is read', () => {
    const { fontFaces } = parseFontFaces(`
      @font-face { font-family: 'Inter'; src: url('./inter.woff2') format('woff2'); }
    `);

    assert.deepEqual(fontFaces[0].src, ['./inter.woff2']);
  });

  test('local() entries are skipped, the url() beside them is not', () => {
    const { fontFaces } = parseFontFaces(`
      @font-face { font-family: 'Inter'; src: local('Inter'), url('./inter.woff2') format('woff2'); }
    `);

    assert.deepEqual(fontFaces[0].src, ['./inter.woff2']);
  });

  test('a data: URL survives its own commas', () => {
    const { fontFaces } = parseFontFaces(`
      @font-face { font-family: 'Inlined'; src: url('data:font/woff2;base64,d09GMgAB,AAA=') format('woff2'); }
    `);

    assert.deepEqual(fontFaces[0].src, ['data:font/woff2;base64,d09GMgAB,AAA=']);
  });

  test('every entry of a multi-format src is kept, in order', () => {
    const { fontFaces } = parseFontFaces(`
      @font-face {
        font-family: 'Inter';
        src: url('./inter.woff2') format('woff2'),
             url('./inter.woff') format('woff'),
             url('./inter.ttf') format('truetype');
      }
    `);

    assert.deepEqual(fontFaces[0].src, ['./inter.woff2', './inter.woff', './inter.ttf']);
  });

  test('a face built only from local() reports no source', () => {
    const { fontFaces } = parseFontFaces(`
      @font-face { font-family: 'Local Only'; src: local('Arial'), local('ArialMT'); }
    `);

    assert.deepEqual(fontFaces[0].src, []);
  });
});
