import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createFontStack } from '@capsizecss/core';

import arial from '@capsizecss/metrics/arial';
import helvetica from '@capsizecss/metrics/helvetica';
import timesNewRoman from '@capsizecss/metrics/timesNewRoman';
import courierNew from '@capsizecss/metrics/courierNew';

import inter from '@capsizecss/metrics/inter';
import openSans from '@capsizecss/metrics/openSans';
import lato from '@capsizecss/metrics/lato';
import montserrat from '@capsizecss/metrics/montserrat';
import playfairDisplay from '@capsizecss/metrics/playfairDisplay';
import firaCode from '@capsizecss/metrics/firaCode';
import merriweather from '@capsizecss/metrics/merriweather';
import oswald from '@capsizecss/metrics/oswald';
import roboto from '@capsizecss/metrics/roboto';

import { calculateVerticalOverrides } from '../src/calc/vertical-overrides.ts';
import { extractMetrics } from '../src/fonts/extract-metrics.ts';

/**
 * @capsizecss/core is the reference implementation. If FontShim's numbers
 * diverge from createFontStack(), FontShim is wrong — that is the whole point
 * of this file. Any deliberate divergence (variable font weights, roadmap
 * phase 3) must be asserted explicitly rather than silently tolerated here.
 */

const DESCRIPTOR_PATTERN =
  /^\s*(size-adjust|ascent-override|descent-override|line-gap-override):\s*([^;]+);/gm;

/** Pull the override descriptors out of a generated @font-face block. */
function parseDescriptors(css: string): Map<string, number> {
  const found = new Map<string, number>();
  for (const [, name, value] of css.matchAll(DESCRIPTOR_PATTERN)) {
    found.set(name, Number.parseFloat(value));
  }
  return found;
}

/** CSS is written at two decimals, so that is the precision worth comparing. */
function round(value: number): number {
  return Math.round(value * 100) / 100;
}

const fallbacks = [arial, helvetica, timesNewRoman, courierNew];
const webFonts = [
  inter, openSans, lato, montserrat, playfairDisplay,
  firaCode, merriweather, oswald, roboto,
];

describe('vertical overrides match @capsizecss/core', () => {
  for (const webFont of webFonts) {
    for (const fallback of fallbacks) {
      test(`${webFont.familyName} on ${fallback.familyName}`, () => {
        const reference = parseDescriptors(
          createFontStack([webFont, fallback]).fontFaces
        );
        const ours = calculateVerticalOverrides(webFont, fallback);

        const mine: Record<string, number> = {
          'size-adjust': Number.parseFloat(ours.sizeAdjust),
          'ascent-override': Number.parseFloat(ours.ascentOverride),
          'descent-override': Number.parseFloat(ours.descentOverride),
          'line-gap-override': Number.parseFloat(ours.lineGapOverride),
        };

        assert.ok(reference.size > 0, 'reference emitted no descriptors');

        // Capsize omits a descriptor when it matches the fallback's own value,
        // so only compare the ones it actually wrote.
        for (const [name, expected] of reference) {
          assert.equal(
            round(mine[name]),
            round(expected),
            `${name}: expected ${round(expected)}%, got ${round(mine[name])}%`
          );
        }
      });
    }
  }
});

describe('metrics extracted from a real font file', () => {
  // Lives in the CLI package because that is where end-to-end runs happen.
  const fixture = new URL(
    '../../cli/test-fixtures/fonts/inter-regular.woff2',
    import.meta.url
  );

  test('Inter woff2 on Arial matches @capsizecss/core', async () => {
    const { metrics, familyName } = await extractMetrics(readFileSync(fixture));

    const reference = parseDescriptors(
      createFontStack([{ ...metrics, familyName }, arial]).fontFaces
    );
    const ours = calculateVerticalOverrides(metrics, arial);

    assert.equal(
      round(Number.parseFloat(ours.sizeAdjust)),
      round(reference.get('size-adjust')!)
    );
    assert.equal(
      round(Number.parseFloat(ours.ascentOverride)),
      round(reference.get('ascent-override')!)
    );
    assert.equal(
      round(Number.parseFloat(ours.descentOverride)),
      round(reference.get('descent-override')!)
    );
  });

  test('xWidthAvg is unpack\'s weighted value, not a hand-rolled average', async () => {
    const { metrics } = await extractMetrics(readFileSync(fixture));
    // Regression guard: an unweighted mean over [a-zA-Z0-9] lands near 1230 for
    // Inter, which is what the removed opentype.js path used to produce.
    assert.equal(metrics.xWidthAvg, 978);
  });
});
