# FontShim

Generates fallback CSS that keeps text from shifting when your webfont loads.

Until a webfont finishes loading, the browser renders a fallback. If that fallback has different metrics, text reflows the moment the real font swaps in, and that reflow is layout shift. [Capsize](https://github.com/seek-oss/capsize) computes the fix, but it needs the metrics handed to it and reads only a font's default instance, so a variable font declared `font-weight: 100 900` gets one `size-adjust` for every weight even though bold is measurably wider. FontShim scans your stylesheets, finds the actual font files, and emits one fallback `@font-face` per weight your CSS actually uses, each measured from its own instance.

## Usage

```bash
npx fontshim --css-dir src/styles --output-file fontshim.css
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

The output never rewrites your own `@font-face` rules. It supplements them: a `--font-<name>` custom property carrying the full fallback stack, plus one fallback `@font-face` per platform font. The only change on your end is `font-family: var(--font-inter);`, written once. By default it also writes an `fontshim-proof.html` beside the CSS, so you can see the swap happen in your own browser instead of trusting a number.

Full documentation, the math behind it, and known limitations: [github.com/tomvansichem/fontshim](https://github.com/tomvansichem/fontshim).

## License

MIT
