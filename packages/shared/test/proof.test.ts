import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import inter from '@capsizecss/metrics/inter';

import { generateCSS } from '../src/calc/generate-css.ts';
import { generateProof } from '../src/proof/generate-proof.ts';
import type { FontMetrics } from '../src/fonts/extract-metrics.ts';

const metrics: FontMetrics = {
  ascent: inter.ascent,
  descent: inter.descent,
  lineGap: inter.lineGap,
  unitsPerEm: inter.unitsPerEm,
  capHeight: inter.capHeight,
  xHeight: inter.xHeight,
  xWidthAvg: inter.xWidthAvg,
  subsets: inter.subsets,
};

const FONT_BYTES = new Uint8Array([0x77, 0x4f, 0x46, 0x32, 0x00, 0x01]);

function build(fontFamily = 'Inter') {
  const css = generateCSS([{ fontFamily, fontWeight: '400', fontStyle: 'normal', metrics }], {
    category: 'sans-serif',
  });

  const proof = generateProof(
    [
      {
        family: css.families[0],
        faces: [{ weight: '400', style: 'normal', data: FONT_BYTES, format: 'woff2' }],
        specimens: [{ weight: 400, style: 'normal' }],
      },
    ],
    { cssHref: 'fontshim.css', category: 'sans-serif' }
  );

  return { css, proof };
}

/**
 * The proof page is only worth anything if it measures the file the user will
 * ship. It imports that stylesheet rather than restating it, and it names the
 * fallback faces to work out which one this machine resolved — a name Capsize
 * chooses, not FontShim. If those two ever drift apart the page keeps working
 * and starts lying, which is the one failure worth a test.
 */
describe('proof page', () => {
  test('every fallback face it looks for exists in the generated CSS', () => {
    const { css, proof } = build();
    const runtime = JSON.parse(
      /window\.__FONTSHIM_PROOF__ = (\{.*?\});<\/script>/s.exec(proof.html)![1]
    ) as { families: { fallbackFaces: { faceName: string }[] }[] };

    const names = runtime.families[0].fallbackFaces.map((face) => face.faceName);
    assert.ok(names.length > 0, 'no fallback faces were described to the page');

    for (const name of names) {
      assert.ok(
        css.full.includes(`font-family: "${name}"`),
        `the page looks for a face the CSS never declares: ${name}`
      );
    }
  });

  test('it points at the stylesheet instead of copying it', () => {
    const { proof } = build();
    assert.match(proof.html, /<link rel="stylesheet" href="fontshim.css">/);
    assert.ok(!proof.html.includes('size-adjust'), 'the overrides were copied into the page');
  });

  test('the shimmed column uses the custom property the CSS declares', () => {
    const { css, proof } = build();
    assert.ok(proof.html.includes(`var(${css.families[0].customProperty})`));
  });

  test('the baseline column keeps the platform fonts but drops the overrides', () => {
    const { proof } = build();

    const baseline = /data-specimen="[^"]*-plain" style="([^"]*)"/.exec(proof.html)![1];

    // The sans-serif stack, spelled out: the webfont, then every platform font
    // it was measured against, then the generic family — and not one of the
    // generated fallback faces, which is what makes the column a baseline.
    assert.equal(
      baseline,
      'font-family: Inter, -apple-system, &quot;Segoe UI&quot;, Roboto, ' +
        '&quot;Helvetica Neue&quot;, Arial, sans-serif; font-weight: 400; font-style: normal;'
    );
  });

  test('the font travels with the page', () => {
    const { proof } = build();
    assert.ok(proof.html.includes('data:font/woff2;base64,'));
    assert.equal(proof.embeddedBytes, FONT_BYTES.byteLength);
  });

  test('a name with spaces is quoted in the baseline stack, a keyword is not', () => {
    const { proof } = build('Playfair Display');
    assert.ok(proof.html.includes('&quot;Playfair Display&quot;, -apple-system'));
  });
});
