# FontShim

Generate font-fallback CSS for the fonts your project already has, including the ones you ship as a variable font.

> **Status:** the engine is done and tested: Capsize parity, per-weight variable-font instancing, path resolution, 94 automated tests. `npx fontshim` isn't live yet (not published to npm), but the CLI itself works today from a clone. See [Status](#status).

## The problem

Until a webfont finishes loading, the browser renders a fallback. If that fallback has different metrics, text reflows the moment the real font swaps in. That reflow is layout shift.

The fix is well understood: declare a second `@font-face` for the fallback carrying `ascent-override`, `descent-override`, `line-gap-override` and `size-adjust`. [Capsize](https://github.com/seek-oss/capsize) does that math, and does it well. FontShim uses it rather than reinventing it.

Capsize doesn't do two things, though.

**1. It does not find your fonts.** Capsize is a library: you supply the metrics, name the fallback, and wire the stack up yourself. Fontpie is a CLI, but you type a path per font file. Neither reads your stylesheets.

**2. It ignores variable font weights.** `@capsizecss/unpack` has no `fvar` awareness at all: it reads the font's default instance and nothing else. So for a font declared `font-weight: 100 900`, weight 700 gets handed the exact same `size-adjust` as weight 400, even though bold is measurably wider. Capsize, `next/font` and every other tool built on this share the same blind spot.

## What FontShim does

Point it at your stylesheets. It reads your `@font-face` rules, resolves the `url()`s to the actual font files on disk, extracts metrics, and writes a fallback stylesheet you can import.

```bash
git clone https://github.com/tomvansichem/fontshim.git
cd fontshim
npm install
npm run build --workspace=packages/cli
node packages/cli/dist/index.js --css-dir src/styles --output-file fontshim.css
```

Run it with no flags for an interactive walkthrough: it asks where your CSS is, what kind of typeface it is, and where to write the result. `--css-dir` and `--output-file` together skip the questions.

| Flag | | |
|---|---|---|
| `-c, --css-dir <dir>` | required (non-interactive) | Directory to scan for CSS files, recursively |
| `-o, --output-file <file>` | required (non-interactive) | Where to write the generated CSS |
| `-t, --category <category>` | optional, default `sans-serif` | `sans-serif`, `serif`, or `monospace` |
| `-s, --static-dir <dir>` | optional | Folder your server serves, for `url()` paths starting with `/` |
| `--no-proof` | optional | Skip the proof page written beside the CSS |
| `-i, --interactive` | optional | Ask the questions even when flags are given |
| `-v, --version` / `-h, --help` | | Print the version / show usage and exit |

Paths are relative to the directory you run the command in. Full usage: `node packages/cli/dist/index.js --help`.

For variable fonts it emits **one fallback `@font-face` per weight your CSS actually uses**, each measured from that instance, not the default one. For [Inter](https://rsms.me/inter/), that's `size-adjust: 105.26%` at weight 300 against Arial and `110.19%` at weight 700, where every other tool built on Capsize hands both the same 107.12%. Measured against real out-of-sample text, that keeps ordinary mixed-case content (body copy, UI strings, headlines) within a median 0.75% of the real font's width. Fully uppercase text is the one case that doesn't hold: it deviates by a median 6.23%, because `size-adjust` is calibrated against mixed-case prose. The CLI now warns when it spots one of your selectors rendering a measured font in `text-transform: uppercase`.

The output never rewrites your own `@font-face` rules. It supplements them: a `--font-<name>` custom property carrying the full fallback stack, plus one fallback `@font-face` per platform font. The only change on your end is `font-family: var(--font-inter);`, written once. By default it also writes an `fontshim-proof.html` beside the CSS, so you can see the swap happen in your own browser instead of trusting a number (`--no-proof` to skip it).

## Scope

**Non-goals.** No accounts, no database, no dashboard. No re-implementation of Capsize's math. No element-level `letter-spacing` output: `size-adjust` covers width scaling, and the rest is diagnostics.

Google Fonts and other CDN links aren't fetched directly. FontShim reads local `@font-face` rules; it doesn't follow a `<link>` or `@import` out to a remote stylesheet. It doesn't need to, since the `url()` inside an `@font-face` can already point anywhere: save the CSS that link serves (e.g. the response from `https://fonts.googleapis.com/css2?family=...`) as a file in your `--css-dir`, and FontShim fetches the font files from there. You never need to download the fonts yourself.

## Status

| | |
|---|---|
| Scan a CSS directory for `@font-face` | ✅ works |
| Resolve relative & root-relative font paths | ✅ works (`--static-dir`, project-root walk) |
| Vertical overrides + `size-adjust`, one fallback face per platform font | ✅ parity-tested against Capsize's own `createFontStack()` |
| Per-weight variable font fallbacks | ✅ the headline feature: instanced per weight actually used in your CSS |
| Uppercase-text warning | ✅ flags selectors where `size-adjust` is known to under-correct |
| CLI error messages, `--help`, generated proof page | ✅ |
| Test suite | ✅ 94 cases: Capsize parity, path resolution, variable-font instancing, generated CSS shape |
| `npx fontshim` | ❌ not published to npm yet, build and run from a clone in the meantime |

## Prior art

- [Capsize](https://github.com/seek-oss/capsize) — the metrics and the math. FontShim depends on it.
- [Fontpie](https://github.com/nicolo-ribaudo/fontpie) — CLI, one font file at a time.
- [W3C CSSWG #5533](https://github.com/w3c/csswg-drafts/issues/5533) — `advance-override`, proposed and closed. Had it shipped, less of this would be necessary.

## Contributing

A personal side-project, built for learning. Not accepting contributions right now, but fork it if it's useful to you.

## License

MIT
