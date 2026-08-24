import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createFontStack } from '@capsizecss/core';

import arial from '@capsizecss/metrics/arial';

import { extractMetrics } from '../src/fonts/extract-metrics.ts';
import { openVariableFont } from '../src/fonts/variable-font.ts';
import { calculateVerticalOverrides } from '../src/calc/vertical-overrides.ts';
import { generateCSS } from '../src/calc/generate-css.ts';
import { collectFontWeights } from '../src/css/collect-font-weights.ts';
import { parseFontWeight, parseFontWeightRange, normalizeFontWeight } from '../src/css/font-weight.ts';
import { parseFontFaces } from '../src/css/parse-fontface.ts';

/**
 * Phase 3's bargain: a static font's numbers stay Capsize's to the last decimal,
 * and a variable font's numbers move — on purpose, by an amount asserted here
 * rather than left to chance. The maths never changes; only which instance of
 * the font is handed to it.
 */

const variableFixture = new URL(
  '../../cli/test-fixtures/fonts/inter-variable.woff2',
  import.meta.url
);
const staticFixture = new URL(
  '../../cli/test-fixtures/fonts/inter-regular.woff2',
  import.meta.url
);

function sizeAdjustOf(metrics: Parameters<typeof calculateVerticalOverrides>[0]): number {
  return Number.parseFloat(calculateVerticalOverrides(metrics, arial).sizeAdjust);
}

describe('reading the weight axis', () => {
  test('a static font has nothing to instance', async () => {
    const buffer = readFileSync(staticFixture);
    const { metrics } = await extractMetrics(buffer);
    assert.equal(await openVariableFont(buffer, metrics), null);
  });

  test('Inter Variable reports its wght axis', async () => {
    const buffer = readFileSync(variableFixture);
    const { metrics } = await extractMetrics(buffer);
    const variable = await openVariableFont(buffer, metrics);

    assert.ok(variable, 'expected a variable font');
    assert.deepEqual(variable.axis, { min: 100, default: 400, max: 900 });
  });
});

describe('measuring instances', () => {
  test('the default instance reproduces unpack exactly', async () => {
    const buffer = readFileSync(variableFixture);
    const { metrics } = await extractMetrics(buffer);
    const variable = await openVariableFont(buffer, metrics);
    assert.ok(variable);

    // The whole approach rests on this: the ratio at the default coordinate is
    // 1, so @capsizecss/unpack's own xWidthAvg survives untouched.
    assert.equal(variable.metricsForWeight(400).xWidthAvg, metrics.xWidthAvg);
  });

  test('width grows with weight, and only width', async () => {
    const buffer = readFileSync(variableFixture);
    const { metrics } = await extractMetrics(buffer);
    const variable = await openVariableFont(buffer, metrics);
    assert.ok(variable);

    const widths = [100, 300, 400, 700, 900].map(
      (weight) => variable.metricsForWeight(weight).xWidthAvg
    );

    for (let index = 1; index < widths.length; index += 1) {
      assert.ok(
        widths[index] > widths[index - 1],
        `expected a wider average at each step, got ${widths.join(', ')}`
      );
    }

    // This is the defect phase 3 exists to fix: one number for the whole axis.
    const spread = (widths.at(-1)! - widths[0]) / widths[0];
    assert.ok(spread > 0.05, `expected over 5% between thin and black, got ${(spread * 100).toFixed(1)}%`);

    // Vertical metrics come from unpack and are not re-derived per instance.
    const bold = variable.metricsForWeight(900);
    assert.equal(bold.ascent, metrics.ascent);
    assert.equal(bold.descent, metrics.descent);
    assert.equal(bold.capHeight, metrics.capHeight);
    assert.equal(bold.xHeight, metrics.xHeight);
  });

  test('the axis is continuous — 388 sits between 300 and 400', async () => {
    const buffer = readFileSync(variableFixture);
    const { metrics } = await extractMetrics(buffer);
    const variable = await openVariableFont(buffer, metrics);
    assert.ok(variable);

    // A weight is a point on an axis, not one of nine steps. Snapping to
    // hundreds would quietly measure the wrong instance for every project that
    // sets a weight off the grid.
    const [low, odd, high] = [300, 388, 400].map(
      (weight) => variable.metricsForWeight(weight).xWidthAvg
    );
    assert.ok(low < odd && odd < high, `expected ${low} < ${odd} < ${high}`);
  });

  test('weights outside the axis are clamped, as a browser clamps them', async () => {
    const buffer = readFileSync(variableFixture);
    const { metrics } = await extractMetrics(buffer);
    const variable = await openVariableFont(buffer, metrics);
    assert.ok(variable);

    assert.equal(variable.metricsForWeight(50).xWidthAvg, variable.metricsForWeight(100).xWidthAvg);
    assert.equal(variable.metricsForWeight(1000).xWidthAvg, variable.metricsForWeight(900).xWidthAvg);
  });
});

describe('divergence from the default instance is deliberate', () => {
  test('regular matches @capsizecss/core, bold does not', async () => {
    const buffer = readFileSync(variableFixture);
    const { metrics, familyName } = await extractMetrics(buffer);
    const variable = await openVariableFont(buffer, metrics);
    assert.ok(variable);

    const reference = Number.parseFloat(
      createFontStack([{ ...metrics, familyName }, arial]).fontFaces.match(
        /size-adjust:\s*([\d.]+)%/
      )![1]
    );

    assert.equal(
      Math.round(sizeAdjustOf(variable.metricsForWeight(400)) * 100),
      Math.round(reference * 100),
      'the default instance must still land exactly on Capsize'
    );

    const bold = sizeAdjustOf(variable.metricsForWeight(700));
    assert.ok(
      bold - reference > 2,
      `bold should need over 2 points more size-adjust than regular, got ${bold.toFixed(2)}% vs ${reference.toFixed(2)}%`
    );
  });

  test('the maths stays Capsize\'s — only the instance changes', async () => {
    const buffer = readFileSync(variableFixture);
    const { metrics, familyName } = await extractMetrics(buffer);
    const variable = await openVariableFont(buffer, metrics);
    assert.ok(variable);

    const boldMetrics = variable.metricsForWeight(700);
    const reference = Number.parseFloat(
      createFontStack([{ ...boldMetrics, familyName }, arial]).fontFaces.match(
        /size-adjust:\s*([\d.]+)%/
      )![1]
    );

    assert.equal(
      Math.round(sizeAdjustOf(boldMetrics) * 100),
      Math.round(reference * 100)
    );
  });
});

describe('reading font-weight from CSS', () => {
  test('absolute weights and keywords', () => {
    assert.equal(parseFontWeight('600'), 600);
    assert.equal(parseFontWeight(' Normal '), 400);
    assert.equal(parseFontWeight('bold'), 700);
    assert.equal(parseFontWeight('bolder'), null);
    assert.equal(parseFontWeight('lighter'), null);
    assert.equal(parseFontWeight('inherit'), null);
    assert.equal(parseFontWeight('0'), null);
  });

  test('ranges', () => {
    assert.deepEqual(parseFontWeightRange('100 900'), { min: 100, max: 900 });
    assert.deepEqual(parseFontWeightRange('900 100'), { min: 100, max: 900 });
    assert.deepEqual(parseFontWeightRange('normal bold'), { min: 400, max: 700 });
    assert.deepEqual(parseFontWeightRange('500'), { min: 500, max: 500 });
    assert.equal(parseFontWeightRange('100 400 900'), null);
  });

  test('bold and 700 are the same face', () => {
    assert.equal(normalizeFontWeight('bold'), '700');
    assert.equal(normalizeFontWeight('  700 '), '700');
    assert.equal(normalizeFontWeight('100   900'), '100 900');
  });

  test('the weights a stylesheet asks for, and only those', () => {
    const weights = collectFontWeights(`
      @font-face { font-family: 'Inter'; font-weight: 100 900; src: url(a.woff2); }
      body { font-weight: 400 }
      h1 { font-weight: 700 }
      .x { font-weight: bold }
      .y { font-weight: bolder }
      @media (min-width: 40em) { .z { font-weight: 300 } }
    `);

    // 100 900 is the file's own descriptor, not a weight anything is set in;
    // bold folds into 700; bolder cannot be resolved from a stylesheet alone.
    assert.deepEqual(weights, [300, 400, 700]);
  });

  test('non-round weights are collected verbatim', () => {
    assert.deepEqual(
      collectFontWeights('body { font-weight: 388 } h1 { font-weight: 726 }'),
      [388, 726]
    );
  });

  test('a @font-face range survives parsing', () => {
    const { fontFaces } = parseFontFaces(`
      @font-face { font-family: 'Inter'; font-weight: 100 900; src: url(a.woff2); }
    `);

    assert.equal(fontFaces.length, 1);
    assert.equal(fontFaces[0].fontWeight, '100 900');
    assert.deepEqual(fontFaces[0].fontWeightRange, { min: 100, max: 900 });
  });
});

describe('generated CSS for a variable family', () => {
  const base: FontMetricsInput = {
    ascent: 1984,
    descent: -494,
    lineGap: 0,
    unitsPerEm: 2048,
    capHeight: 1490,
    xHeight: 1118,
    xWidthAvg: 978,
    subsets: { latin: { xWidthAvg: 978 }, thai: { xWidthAvg: 978 } },
  };
  type FontMetricsInput = Parameters<typeof calculateVerticalOverrides>[0] & {
    subsets: Record<'latin' | 'thai', { xWidthAvg: number }>;
  };

  const scaled = (factor: number): FontMetricsInput => ({
    ...base,
    xWidthAvg: Math.round(base.xWidthAvg * factor),
    subsets: {
      latin: { xWidthAvg: Math.round(base.xWidthAvg * factor) },
      thai: { xWidthAvg: Math.round(base.xWidthAvg * factor) },
    },
  });

  test('one face per platform font per weight, each carrying its weight', () => {
    const output = generateCSS([
      {
        fontFamily: 'Inter',
        fontWeight: '100 900',
        fontStyle: 'normal',
        metrics: base,
        instances: [
          { weight: 400, metrics: base },
          { weight: 700, metrics: scaled(1.018) },
        ],
      },
    ]);

    // The header prose mentions @font-face too, so match the rule itself.
    const faces = output.full.match(/@font-face \{/g) ?? [];
    assert.equal(faces.length, 10, 'five platform fonts at two weights');
    assert.equal((output.full.match(/font-weight: 400;/g) ?? []).length, 5);
    assert.equal((output.full.match(/font-weight: 700;/g) ?? []).length, 5);
    assert.deepEqual(output.families[0].weights, [400, 700]);
    assert.match(output.full, /measured against 5 platform fonts at 2 weights/);
  });

  test('bold really is wider in the output, not just in the metrics', () => {
    const output = generateCSS([
      {
        fontFamily: 'Inter',
        fontWeight: '100 900',
        fontStyle: 'normal',
        metrics: base,
        instances: [
          { weight: 400, metrics: base },
          { weight: 700, metrics: scaled(1.018) },
        ],
      },
    ]);

    const adjustments = [...output.full.matchAll(/size-adjust:\s*([\d.]+)%/g)].map((match) =>
      Number.parseFloat(match[1])
    );
    const regular = adjustments.slice(0, 5);
    const bold = adjustments.slice(5);

    for (let index = 0; index < regular.length; index += 1) {
      assert.ok(
        bold[index] > regular[index],
        `weight 700 should need more size-adjust than 400: ${bold[index]} vs ${regular[index]}`
      );
    }
  });

  test('non-round weights reach the descriptors unrounded', () => {
    const output = generateCSS([
      {
        fontFamily: 'Inter',
        fontWeight: '100 900',
        fontStyle: 'normal',
        metrics: base,
        instances: [
          { weight: 388, metrics: scaled(0.998) },
          { weight: 726, metrics: scaled(1.02) },
        ],
      },
    ]);

    assert.equal((output.full.match(/font-weight: 388;/g) ?? []).length, 5);
    assert.equal((output.full.match(/font-weight: 726;/g) ?? []).length, 5);
    assert.doesNotMatch(output.full, /font-weight: (400|700);/, 'nothing may round to the nearest hundred');
    assert.deepEqual(output.families[0].weights, [388, 726]);
    assert.match(output.full, /\/\* weight 388 \*\//);
  });

  test('a single used weight reads like a static font, measured from the right instance', () => {
    const output = generateCSS([
      {
        fontFamily: 'Inter',
        fontWeight: '100 900',
        fontStyle: 'normal',
        metrics: base,
        instances: [{ weight: 700, metrics: scaled(1.018) }],
      },
    ]);

    assert.equal((output.full.match(/@font-face \{/g) ?? []).length, 5);
    assert.doesNotMatch(output.full, /font-weight:/, 'one weight needs no descriptor to choose between');
    assert.doesNotMatch(output.full, /\/\* weight /);
    assert.match(output.full, /measured against 5 platform fonts at weight 700/);

    // Still the bold instance, not the default one.
    const first = Number.parseFloat(output.full.match(/size-adjust:\s*([\d.]+)%/)![1]);
    const reference = generateCSS([
      { fontFamily: 'Inter', fontWeight: '400', fontStyle: 'normal', metrics: base },
    ]);
    assert.ok(first > Number.parseFloat(reference.full.match(/size-adjust:\s*([\d.]+)%/)![1]));
  });
});
