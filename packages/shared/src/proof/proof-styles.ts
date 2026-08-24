/**
 * The proof page's own styling.
 *
 * Every custom property here is prefixed `--ui-`: the page imports the
 * generated CSS, which owns the unprefixed `--font-*` namespace, and the two
 * must not be able to collide.
 */
export const PROOF_STYLES = `
:root {
  --ui-bg: #fbfbfa;
  --ui-surface: #ffffff;
  --ui-ink: #17181a;
  --ui-muted: #6b6f76;
  --ui-line: #e4e4e6;
  --ui-line-strong: #c9cacd;
  --ui-shim: #0a7d55;
  --ui-shim-soft: #e6f4ee;
  --ui-plain: #b4530a;
  --ui-plain-soft: #fbeee0;
  --ui-radius: 10px;
  --ui-sans: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  --ui-mono: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}

@media (prefers-color-scheme: dark) {
  :root {
    --ui-bg: #121316;
    --ui-surface: #1a1c1f;
    --ui-ink: #ecedef;
    --ui-muted: #969ba2;
    --ui-line: #2a2d31;
    --ui-line-strong: #3c4046;
    --ui-shim: #4ecb92;
    --ui-shim-soft: #14291f;
    --ui-plain: #e6a44e;
    --ui-plain-soft: #2c2214;
  }
}

* { box-sizing: border-box; }

body {
  margin: 0;
  background: var(--ui-bg);
  color: var(--ui-ink);
  font-family: var(--ui-sans);
  font-size: 15px;
  line-height: 1.55;
  -webkit-font-smoothing: antialiased;
}

.wrap {
  max-width: 1120px;
  margin: 0 auto;
  padding: 0 28px 96px;
}

/* ── Header ──────────────────────────────────────────────────────── */

.bar {
  position: sticky;
  top: 0;
  z-index: 10;
  background: color-mix(in srgb, var(--ui-bg) 88%, transparent);
  backdrop-filter: saturate(180%) blur(12px);
  border-bottom: 1px solid var(--ui-line);
}

.bar__inner {
  max-width: 1120px;
  margin: 0 auto;
  padding: 12px 28px;
  display: flex;
  align-items: center;
  gap: 16px;
}

.bar__title {
  font-size: 14px;
  font-weight: 600;
  letter-spacing: -0.01em;
  margin: 0;
}

.bar__title span {
  color: var(--ui-muted);
  font-weight: 400;
}

.bar__spacer { flex: 1; }

.state {
  font-family: var(--ui-mono);
  font-size: 12px;
  color: var(--ui-muted);
  white-space: nowrap;
}

.state b {
  color: var(--ui-ink);
  font-weight: 600;
}

button {
  font: inherit;
  font-size: 13px;
  font-weight: 550;
  color: var(--ui-ink);
  background: var(--ui-surface);
  border: 1px solid var(--ui-line-strong);
  border-radius: 7px;
  padding: 6px 13px;
  cursor: pointer;
  white-space: nowrap;
}

button:hover { border-color: var(--ui-ink); }
button[aria-pressed="true"] {
  background: var(--ui-ink);
  border-color: var(--ui-ink);
  color: var(--ui-bg);
}

kbd {
  font-family: var(--ui-mono);
  font-size: 11px;
  border: 1px solid var(--ui-line-strong);
  border-bottom-width: 2px;
  border-radius: 4px;
  padding: 1px 5px;
  color: var(--ui-muted);
}

/* ── Intro ───────────────────────────────────────────────────────── */

.lede { padding: 48px 0 8px; max-width: 62ch; }

h1 {
  font-size: 30px;
  line-height: 1.15;
  letter-spacing: -0.025em;
  margin: 0 0 14px;
}

.lede p { margin: 0 0 12px; color: var(--ui-muted); }
.lede strong { color: var(--ui-ink); font-weight: 600; }

.verdict {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin: 32px 0 0;
  padding: 0;
  list-style: none;
}

.verdict li {
  flex: 1 1 220px;
  background: var(--ui-surface);
  border: 1px solid var(--ui-line);
  border-radius: var(--ui-radius);
  padding: 18px 20px;
}

.verdict dt {
  font-size: 12px;
  color: var(--ui-muted);
  margin: 0 0 6px;
}

.verdict dd {
  margin: 0;
  font-family: var(--ui-mono);
  font-size: 34px;
  font-variant-numeric: tabular-nums;
  letter-spacing: -0.02em;
}

.verdict li.is-shim dd { color: var(--ui-shim); }
.verdict li.is-plain dd { color: var(--ui-plain); }

/* ── Family sections ─────────────────────────────────────────────── */

section { margin-top: 72px; }

h2 {
  font-size: 22px;
  letter-spacing: -0.015em;
  margin: 0 0 4px;
}

.meta {
  font-family: var(--ui-mono);
  font-size: 12px;
  color: var(--ui-muted);
  margin: 0 0 24px;
}

.specimen-group { margin-bottom: 34px; }

.specimen-group__label {
  font-family: var(--ui-mono);
  font-size: 12px;
  color: var(--ui-muted);
  border-top: 1px solid var(--ui-line);
  padding-top: 10px;
  margin-bottom: 14px;
}

.pair {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 20px;
}

@media (max-width: 820px) {
  .pair { grid-template-columns: minmax(0, 1fr); }
}

.column__head {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 12px;
  font-weight: 600;
  margin-bottom: 8px;
}

.dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex: none;
}

.is-shim .dot { background: var(--ui-shim); }
.is-plain .dot { background: var(--ui-plain); }
.is-shim .column__head { color: var(--ui-shim); }
.is-plain .column__head { color: var(--ui-plain); }

.specimen {
  background: var(--ui-surface);
  border: 1px solid var(--ui-line);
  border-radius: var(--ui-radius);
  padding: 18px;
}

.specimen__line,
.specimen__body {
  margin: 0;
  font-size: 21px;
  line-height: 1.4;
}

.specimen__line {
  display: inline-block;
  white-space: nowrap;
  margin-bottom: 10px;
}

.specimen__body { font-size: 17px; }

.specimen__frame { position: relative; }

/*
 * The frozen outline of the pre-swap box. The text keeps its own height, so
 * once the webfont takes over, the gap between the two is the layout shift:
 * visible without reading a single number.
 */
.ghost {
  position: absolute;
  left: 0;
  right: 0;
  top: 0;
  height: var(--ui-ghost, 0);
  border: 1px dashed var(--ui-line-strong);
  border-radius: 3px;
  pointer-events: none;
  opacity: 0;
  transition: opacity 120ms;
}

body.is-webfont .ghost { opacity: 1; }
.is-shim .ghost { border-color: color-mix(in srgb, var(--ui-shim) 55%, transparent); }
.is-plain .ghost { border-color: color-mix(in srgb, var(--ui-plain) 65%, transparent); }

/* ── Numbers ─────────────────────────────────────────────────────── */

table {
  width: 100%;
  border-collapse: collapse;
  font-family: var(--ui-mono);
  font-size: 12.5px;
  font-variant-numeric: tabular-nums;
}

caption {
  text-align: left;
  font-family: var(--ui-sans);
  font-size: 12px;
  color: var(--ui-muted);
  padding-bottom: 8px;
}

th, td {
  text-align: right;
  padding: 7px 12px;
  border-bottom: 1px solid var(--ui-line);
}

th:first-child, td:first-child { text-align: left; }

thead th {
  font-weight: 600;
  font-size: 11px;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--ui-muted);
  border-bottom-color: var(--ui-line-strong);
}

th[colspan] { text-align: center; border-bottom-color: var(--ui-line); }
thead tr:last-child th { border-bottom-color: var(--ui-line-strong); }
thead th.group-shim { color: var(--ui-shim); }
thead th.group-plain { color: var(--ui-plain); }

td.shim { color: var(--ui-shim); }
td.plain { color: var(--ui-plain); }
td.pending { color: var(--ui-muted); }

/* ── Notices ─────────────────────────────────────────────────────── */

.notice {
  border: 1px solid var(--ui-line-strong);
  border-left-width: 3px;
  border-radius: 6px;
  background: var(--ui-surface);
  padding: 14px 16px;
  margin: 24px 0;
  font-size: 13.5px;
}

.notice--error { border-left-color: var(--ui-plain); }
.notice code { font-family: var(--ui-mono); font-size: 12.5px; }
.notice[hidden] { display: none; }

footer {
  margin-top: 80px;
  padding-top: 20px;
  border-top: 1px solid var(--ui-line);
  font-size: 12.5px;
  color: var(--ui-muted);
}
`;
