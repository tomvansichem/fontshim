import type { FontCategory } from '../constants/fallback-stacks';
import type { GeneratedFamily } from '../calc/generate-css';
import { FONTSHIM_FILE_MARKER } from '../calc/generate-css';
import { PROOF_STYLES } from './proof-styles';
import { PROOF_SCRIPT } from './proof-script';

/** One real font file, embedded so the page works from disk in every browser. */
export interface ProofFace {
  /** The `@font-face` descriptor as the project declares it: `400`, `bold`, `100 900`. */
  weight: string;
  style: string;
  /** The file itself. */
  data: Uint8Array;
  format: string;
}

/** One weight to demonstrate, and the style it is set in. */
export interface ProofSpecimen {
  weight: number | string;
  style: string;
}

export interface ProofFamilyInput {
  family: GeneratedFamily;
  faces: ProofFace[];
  specimens: ProofSpecimen[];
}

export interface GenerateProofOptions {
  /** Path from the proof page to the generated CSS, as an href. */
  cssHref: string;
  category: FontCategory;
}

export interface GeneratedProof {
  html: string;
  /** Bytes of font data embedded in the page — the bulk of its size. */
  embeddedBytes: number;
}

/** A line that stays on one line: the width check, uncoupled from wrapping. */
const LINE_SAMPLE = 'Hamburgefonstiv 0123456789';

/**
 * A paragraph long enough to wrap several times.
 *
 * Wrapping is where a layout shift becomes visible rather than merely
 * measurable: a fallback a few percent too wide breaks to a different line and
 * takes the rest of the page down with it.
 */
const BODY_SAMPLE =
  'The quick brown fox jumps over the lazy dog. Typography is the craft of giving ' +
  'human language a durable visual form, and text that jumps as the webfont arrives ' +
  'breaks that form before anyone has finished the first sentence.';

const MIME_TYPES: Record<string, string> = {
  woff2: 'font/woff2',
  woff: 'font/woff',
  ttf: 'font/ttf',
  otf: 'font/otf',
};

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** JSON safe to sit inside a `<script>` element. */
function embedJson(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}

/** A slug usable as an HTML id. */
function toId(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'family';
}

/** Quote a family name only when CSS needs it; `-apple-system` must stay bare. */
function quoteFamily(name: string): string {
  return /^-?[a-zA-Z_][a-zA-Z0-9_-]*$/.test(name) ? name : `"${name}"`;
}

/**
 * The stack a visitor gets today: the webfont, then the same platform fonts
 * without a single override. It isolates the one variable that matters — the
 * metrics — because everything else about the two columns is identical.
 */
function baselineStack(family: GeneratedFamily, category: FontCategory): string {
  return [family.fontFamily, ...family.fallbackFor, category].map(quoteFamily).join(', ');
}

/** The face names `createFontStack()` gives the generated fallbacks. */
function fallbackFaceName(family: GeneratedFamily, platformFont: string): string {
  return `${family.fontFamily} Fallback: ${platformFont}`;
}

function toDataUrl(face: ProofFace): string {
  const mime = MIME_TYPES[face.format] ?? 'application/octet-stream';
  return `data:${mime};base64,${Buffer.from(face.data).toString('base64')}`;
}

/** `400` and `normal` need no mentioning; anything else does. */
function describeSpecimen(specimen: ProofSpecimen): string {
  const style = specimen.style === 'normal' ? '' : ` ${specimen.style}`;
  return `weight ${specimen.weight}${style}`;
}

function renderSpecimen(
  id: string,
  stack: string,
  specimen: ProofSpecimen,
  kind: 'shim' | 'plain',
  heading: string
): string {
  const style = `font-family: ${stack}; font-weight: ${specimen.weight}; font-style: ${specimen.style};`;
  return `        <div class="column is-${kind}">
          <div class="column__head"><span class="dot"></span>${heading}</div>
          <div class="specimen" data-specimen="${id}" style="${escapeHtml(style)}">
            <span class="specimen__line">${LINE_SAMPLE}</span>
            <div class="specimen__frame">
              <p class="specimen__body">${BODY_SAMPLE}</p>
              <span class="ghost"></span>
            </div>
          </div>
        </div>`;
}

function renderRow(specimen: ProofSpecimen, shimId: string, plainId: string): string {
  const cell = (id: string, metric: string, kind: string) =>
    `<td class="pending" data-cell="${id}:${metric}" data-metric="${metric}" data-kind="${kind}">·</td>`;

  return `          <tr>
            <td>${escapeHtml(describeSpecimen(specimen))}</td>
            ${cell(shimId, 'width', 'shim')}
            ${cell(shimId, 'height', 'shim')}
            ${cell(plainId, 'width', 'plain')}
            ${cell(plainId, 'height', 'plain')}
          </tr>`;
}

function renderFamily(
  input: ProofFamilyInput,
  category: FontCategory,
  index: number
): string {
  const { family, specimens } = input;
  const id = `${toId(family.fontFamily)}-${index}`;
  const shimStack = `var(${family.customProperty})`;
  const plainStack = baselineStack(family, category);

  const groups = specimens.map((specimen, position) => {
    const shimId = `${id}-${position}-shim`;
    const plainId = `${id}-${position}-plain`;
    return {
      specimen,
      shimId,
      plainId,
      html: `      <div class="specimen-group">
        <p class="specimen-group__label">${escapeHtml(describeSpecimen(specimen))}</p>
        <div class="pair">
${renderSpecimen(shimId, shimStack, specimen, 'shim', 'With FontShim')}
${renderSpecimen(plainId, plainStack, specimen, 'plain', 'Without FontShim')}
        </div>
      </div>`,
    };
  });

  return `    <section data-family="${id}">
      <h2>${escapeHtml(family.fontFamily)}</h2>
      <p class="meta" id="meta-${id}">Checking which platform font this machine falls back to…</p>

${groups.map((group) => group.html).join('\n')}

      <table>
        <caption>How far the fallback sits from the webfont it stands in for. Nearer zero is better.</caption>
        <thead>
          <tr>
            <th rowspan="2"></th>
            <th colspan="2" class="group-shim">With FontShim</th>
            <th colspan="2" class="group-plain">Without FontShim</th>
          </tr>
          <tr>
            <th class="group-shim">line width</th>
            <th class="group-shim">block height</th>
            <th class="group-plain">line width</th>
            <th class="group-plain">block height</th>
          </tr>
        </thead>
        <tbody>
${groups.map((group) => renderRow(group.specimen, group.shimId, group.plainId)).join('\n')}
        </tbody>
      </table>
    </section>`;
}

/**
 * Build the page that answers "did this actually work?".
 *
 * The page imports the generated stylesheet rather than restating it, so what
 * it demonstrates is the real artifact: if that file is wrong, the proof shows
 * it wrong. The webfont itself is embedded and added through the FontFace API,
 * which makes the swap reversible — the same handover a visitor's browser
 * performs once, on demand, as often as you like.
 */
export function generateProof(
  families: ProofFamilyInput[],
  options: GenerateProofOptions
): GeneratedProof {
  let embeddedBytes = 0;

  const runtime = {
    families: families.map((input, index) => {
      const id = `${toId(input.family.fontFamily)}-${index}`;
      return {
        id,
        fontFamily: input.family.fontFamily,
        customProperty: input.family.customProperty,
        category: options.category,
        fallbackFaces: input.family.fallbackFor.map((platformFont) => ({
          platformFont,
          faceName: fallbackFaceName(input.family, platformFont),
        })),
        faces: input.faces.map((face) => {
          embeddedBytes += face.data.byteLength;
          return { src: toDataUrl(face), weight: face.weight, style: face.style };
        }),
      };
    }),
  };

  const plural = families.length === 1 ? 'family' : 'families';

  const html = `<!-- ${FONTSHIM_FILE_MARKER} ${families.length} font ${plural}. This is the proof page, safe to delete. -->
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>FontShim proof: ${escapeHtml(families.map((input) => input.family.fontFamily).join(', '))}</title>
<link rel="stylesheet" href="${escapeHtml(options.cssHref)}">
<style>${PROOF_STYLES}</style>
</head>
<body>
<div class="bar">
  <div class="bar__inner">
    <p class="bar__title">FontShim <span>· proof</span></p>
    <div class="bar__spacer"></div>
    <p class="state" id="state">webfont <b>not loaded</b></p>
    <button id="swap">Show webfont</button>
    <button id="loop" aria-pressed="false">Loop</button>
    <kbd>S</kbd>
  </div>
</div>

<div class="wrap">
  <div class="lede">
    <h1>Does the fallback hold its place?</h1>
    <p>Both columns below hold the same text in the same font. The left one uses the stack
    FontShim generated; the right one uses the same platform fonts with <strong>no metric
    overrides</strong>, which is what your visitors see today.</p>
    <p>Press <strong>Show webfont</strong> to hand the text over to the real font, exactly as a
    browser does when the download finishes. The dashed outline marks where the text stood
    before the swap. <strong>Left should not move. Right will.</strong></p>
  </div>

  <ul class="verdict">
    <li class="is-shim">
      <dt>Largest line-width drift with FontShim</dt>
      <dd id="worst-shim">·</dd>
    </li>
    <li class="is-plain">
      <dt>Largest line-width drift without it</dt>
      <dd id="worst-plain">·</dd>
    </li>
  </ul>

  <div class="notice notice--error" id="missing-css" hidden>
    <strong>${escapeHtml(options.cssHref)} was not found next to this file.</strong>
    The proof page imports the generated stylesheet instead of copying it, so the two belong
    in the same folder. Move them back together, or run FontShim again.
  </div>

  <div class="notice notice--error" id="font-error" hidden>
    <strong>The embedded webfont would not load.</strong> <code></code>
  </div>

${families.map((input, index) => renderFamily(input, options.category, index)).join('\n\n')}

  <footer>
    <p>Generated by FontShim. This file is a check, not part of your site: delete it whenever
    you like, and there is no reason to commit it. The fonts are embedded so the page works
    straight from disk; that is why it is large.</p>
  </footer>
</div>

<script>window.__FONTSHIM_PROOF__ = ${embedJson(runtime)};</script>
<script>${PROOF_SCRIPT}</script>
</body>
</html>
`;

  return { html, embeddedBytes };
}
