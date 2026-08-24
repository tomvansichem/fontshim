import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createFontStack } from '@capsizecss/core';

import inter from '@capsizecss/metrics/inter';
import roboto from '@capsizecss/metrics/roboto';
import arial from '@capsizecss/metrics/arial';

import { generateCSS } from '../src/calc/generate-css.ts';
import { getFallbackStack } from '../src/constants/fallback-stacks.ts';
import type { FontMetrics } from '../src/fonts/extract-metrics.ts';

/**
 * The overrides themselves are Capsize's and are covered by parity.test.ts.
 * What is asserted here is everything FontShim decides on top of them: which
 * platform fonts end up in a stack, that a family is grouped rather than
 * repeated per weight, and that an empty result stays empty instead of being
 * reported as a success.
 */

/** Metrics as extractMetrics() would return them for a real font file. */
function metricsOf(source: typeof inter): FontMetrics {
  return {
    ascent: source.ascent,
    descent: source.descent,
    lineGap: source.lineGap,
    unitsPerEm: source.unitsPerEm,
    capHeight: source.capHeight,
    xHeight: source.xHeight,
    xWidthAvg: source.xWidthAvg,
    subsets: source.subsets,
  };
}

describe('generateCSS', () => {
  test('emits one fallback face per platform font in the category', () => {
    const output = generateCSS([
      { fontFamily: 'Inter', fontWeight: '400', fontStyle: 'normal', metrics: metricsOf(inter) },
    ]);

    const expected = getFallbackStack('sans-serif').length;
    const faces = output.full.match(/@font-face \{/g) ?? [];

    assert.equal(faces.length, expected);
    assert.equal(output.families.length, 1);
    assert.equal(output.families[0].customProperty, '--font-inter');
  });

  test('never re-declares the project\'s own @font-face rules', () => {
    const output = generateCSS([
      { fontFamily: 'Inter', fontWeight: '400', fontStyle: 'normal', metrics: metricsOf(inter) },
    ]);

    // Every generated face is a local() fallback; none carries a src: url().
    assert.equal(output.full.includes('url('), false);
  });

  test('a font is not its own fallback', () => {
    const output = generateCSS([
      { fontFamily: 'Roboto', fontWeight: '400', fontStyle: 'normal', metrics: metricsOf(roboto) },
    ]);

    assert.equal(output.full.includes('Roboto Fallback: Roboto'), false);
    assert.equal(
      output.families[0].fallbackFor.length,
      getFallbackStack('sans-serif').length - 1
    );
  });

  test('groups a family instead of repeating it per weight', () => {
    const metrics = metricsOf(inter);
    const output = generateCSS([
      { fontFamily: 'Inter', fontWeight: '400', fontStyle: 'normal', metrics },
      { fontFamily: 'Inter', fontWeight: '700', fontStyle: 'normal', metrics },
      { fontFamily: 'Inter', fontWeight: '400', fontStyle: 'italic', metrics },
    ]);

    assert.equal(output.families.length, 1);
    assert.equal((output.full.match(/@font-face \{/g) ?? []).length, getFallbackStack('sans-serif').length);
  });

  test('two static files at different weights each keep their own metrics', () => {
    // The ordinary way to self-host a non-variable webfont: separate Regular
    // and Bold files, each declared as its own @font-face, neither one a
    // variable font. Using two genuinely different metrics sources stands in
    // for two different real files under one family name.
    const output = generateCSS([
      { fontFamily: 'Inter', fontWeight: '400', fontStyle: 'normal', metrics: metricsOf(inter) },
      { fontFamily: 'Inter', fontWeight: '700', fontStyle: 'normal', metrics: metricsOf(roboto) },
    ]);

    const perWeightCount = getFallbackStack('sans-serif').length; // 'Inter' isn't itself a platform font, so nothing is excluded
    assert.equal(output.families.length, 1);
    assert.deepEqual(output.families[0].weights, [400, 700]);
    assert.equal((output.full.match(/font-weight: 400;/g) ?? []).length, perWeightCount);
    assert.equal((output.full.match(/font-weight: 700;/g) ?? []).length, perWeightCount);

    const adjustments = [...output.full.matchAll(/size-adjust:\s*([\d.]+)%/g)].map((match) =>
      Number.parseFloat(match[1])
    );
    const regular = adjustments.slice(0, perWeightCount);
    const bold = adjustments.slice(perWeightCount);
    assert.notDeepEqual(regular, bold, 'weight 700 must be measured from its own file, not weight 400\'s');
  });

  test('a separate italic static file keeps its own metrics too', () => {
    // Same defect, different axis: an upright and an italic file declared as
    // two @font-face rules at the same weight, neither one variable.
    const output = generateCSS([
      { fontFamily: 'Inter', fontWeight: '400', fontStyle: 'normal', metrics: metricsOf(inter) },
      { fontFamily: 'Inter', fontWeight: '400', fontStyle: 'italic', metrics: metricsOf(roboto) },
    ]);

    const perFaceCount = getFallbackStack('sans-serif').length;
    assert.equal(output.families.length, 1);
    // Both faces share weight 400, so only one distinct weight is reported.
    assert.deepEqual(output.families[0].weights, [400]);
    assert.equal((output.full.match(/font-style: normal;/g) ?? []).length, perFaceCount);
    assert.equal((output.full.match(/font-style: italic;/g) ?? []).length, perFaceCount);
    assert.doesNotMatch(output.full, /font-weight:/, 'weight does not vary here, so it needs no descriptor');

    const adjustments = [...output.full.matchAll(/size-adjust:\s*([\d.]+)%/g)].map((match) =>
      Number.parseFloat(match[1])
    );
    const normal = adjustments.slice(0, perFaceCount);
    const italic = adjustments.slice(perFaceCount);
    assert.notDeepEqual(normal, italic, "the italic face must be measured from its own file, not the upright's");
  });

  test('the required font-family instruction names every family', () => {
    const output = generateCSS([
      { fontFamily: 'Inter', fontWeight: '400', fontStyle: 'normal', metrics: metricsOf(inter) },
      { fontFamily: 'Roboto', fontWeight: '400', fontStyle: 'normal', metrics: metricsOf(roboto) },
    ]);

    assert.ok(output.full.includes('font-family: var(--font-inter);'));
    assert.ok(output.full.includes('font-family: var(--font-roboto);'));
    assert.ok(output.full.includes('--font-inter:'));
    assert.ok(output.full.includes('--font-roboto:'));
  });

  test('a stack ends in the generic family for its category', () => {
    const serif = generateCSS(
      [{ fontFamily: 'Inter', fontWeight: '400', fontStyle: 'normal', metrics: metricsOf(inter) }],
      { category: 'serif' }
    );

    assert.ok(serif.families[0].fontFamilyStack.endsWith(', serif'));
    assert.deepEqual(serif.families[0].fallbackFor, getFallbackStack('serif').map(f => f.familyName));
  });

  test('produces nothing when every font failed', () => {
    const output = generateCSS([
      { fontFamily: 'Inter', fontWeight: '400', fontStyle: 'normal', downloadError: '404' },
      { fontFamily: 'Roboto', fontWeight: '400', fontStyle: 'normal', downloadError: 'timeout' },
    ]);

    assert.equal(output.families.length, 0);
    assert.equal(output.full, '');
  });

  test('the overrides are Capsize\'s, unmodified', () => {
    const output = generateCSS([
      { fontFamily: 'Inter', fontWeight: '400', fontStyle: 'normal', metrics: metricsOf(inter) },
    ]);

    const reference = createFontStack([
      { ...metricsOf(inter), familyName: 'Inter' },
      arial,
    ]);
    const arialFace = reference.fontFaces
      .split('@font-face')
      .find(block => block.includes("local('Arial')"));

    assert.ok(arialFace, 'reference emitted no Arial fallback face');
    for (const line of arialFace.split('\n').map(l => l.trim()).filter(l => l.includes('override') || l.includes('size-adjust'))) {
      assert.ok(output.full.includes(line), `missing from output: ${line}`);
    }
  });
});
