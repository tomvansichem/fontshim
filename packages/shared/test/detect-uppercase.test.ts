import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { detectUppercaseUsage } from '../src/css/detect-uppercase.ts';

describe('detecting text-transform: uppercase on a known font', () => {
  test('matches when uppercase and font-family are declared in the same rule', () => {
    const css = `.badge { text-transform: uppercase; font-family: 'Inter', sans-serif; }`;
    assert.deepEqual(detectUppercaseUsage(css, ['Inter']), [
      { selector: '.badge', fontFamily: 'Inter' },
    ]);
  });

  test('captures a multi-selector prelude verbatim', () => {
    const css = `.badge, .tag { text-transform: uppercase; font-family: Inter; }`;
    assert.deepEqual(detectUppercaseUsage(css, ['Inter']), [
      { selector: '.badge, .tag', fontFamily: 'Inter' },
    ]);
  });

  test('ignores a family FontShim did not measure', () => {
    const css = `.headline { text-transform: uppercase; font-family: Roboto; }`;
    assert.deepEqual(detectUppercaseUsage(css, ['Inter']), []);
  });

  test('ignores text-transform values other than uppercase', () => {
    const css = `.quiet { text-transform: capitalize; font-family: Inter; }`;
    assert.deepEqual(detectUppercaseUsage(css, ['Inter']), []);
  });

  test('does not guess across the cascade', () => {
    // font-family is set on a different rule; a real browser might cascade it
    // onto .inherits-family, but this is exactly the case FontShim declines to
    // guess at rather than risk a false positive.
    const css = `
      h1 { font-family: Inter; }
      .inherits-family { text-transform: uppercase; }
    `;
    assert.deepEqual(detectUppercaseUsage(css, ['Inter']), []);
  });

  test('family name matching ignores case', () => {
    const css = `.badge { text-transform: uppercase; font-family: inter; }`;
    assert.deepEqual(detectUppercaseUsage(css, ['Inter']), [
      { selector: '.badge', fontFamily: 'inter' },
    ]);
  });
});
