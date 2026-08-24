import path from 'path';
import type { ProcessedFont } from './process-fonts';
import { toDisplayPath } from './display-path';

/** A font failure, said in a way the user can act on. */
export interface ExplainedFailure {
  /** Which face failed, and what went wrong. One line. */
  headline: string;
  /** What to do about it — or why there is nothing to do. */
  hint?: string;
}

export interface ExplainOptions {
  /** The `--static-dir` this run was given, if any. */
  staticDir?: string;
}

const GOOGLE_FONTS_CSS = 'https://fonts.googleapis.com/css2';

/** The stylesheet a face was declared in, phrased for the middle of a sentence. */
function declaredIn(font: ProcessedFont): string {
  return font.sourceFile ? `declared in ${toDisplayPath(font.sourceFile)}` : 'in your CSS';
}

/** The path a local `url()` was resolved to, whether the run recorded it or only the error did. */
function attemptedPath(font: ProcessedFont): string | undefined {
  if (font.resolvedUrl) {
    return toDisplayPath(font.resolvedUrl);
  }
  const quoted = font.error?.match(/(?:not found|Invalid font file|read font file): ([^\s(]+)/);
  return quoted ? toDisplayPath(quoted[1]) : undefined;
}

/**
 * Turn a raw processing failure into something the user can act on.
 *
 * Every branch here exists because the underlying error names a symptom and
 * not a cause: `ENOENT` on a root-relative path is really "FontShim has no
 * idea which folder your server serves", and that is the sentence worth
 * printing. Anything unrecognised falls through with its original message
 * rather than being papered over.
 */
export function explainFontFailure(
  font: ProcessedFont,
  options: ExplainOptions = {}
): ExplainedFailure {
  const face = `${font.fontFamily} (${font.fontWeight || '400'})`;
  const error = font.error ?? 'Unknown error';
  const src = font.srcUrl;

  // No file to measure at all.
  if (!src || /No valid font URL/i.test(error)) {
    return {
      headline: `${face} has no url() source.`,
      hint: `FontShim measures the font file itself, so a @font-face built only from local() gives it nothing to read. Add the url() your site actually serves.`,
    };
  }

  if (/^Data URLs/i.test(error)) {
    return {
      headline: `${face} is inlined as a data: URL.`,
      hint: `An inlined font arrives with the stylesheet, so there is no swap and no layout shift to correct. Nothing to do here.`,
    };
  }

  // Root-relative: the one failure a flag actually fixes.
  if (src.startsWith('/') && /not found/i.test(error)) {
    const looked = options.staticDir
      ? `Looked under ${options.staticDir}${src} and found nothing.`
      : `That path means something to your web server, not to your file system.`;
    return {
      headline: `${face}: could not find ${src}.`,
      hint: `${looked} Point --static-dir at the folder your server serves from (public/, static/ and dist/ are the usual ones), so ${src} becomes <that folder>${src}.`,
    };
  }

  if (/Font file not found/i.test(error)) {
    const attempted = attemptedPath(font);
    return {
      headline: `${face}: ${src} does not exist.`,
      hint: `Relative url() values resolve against the stylesheet that declares them, ${declaredIn(font)}.${
        attempted ? ` FontShim looked for ${attempted}.` : ''
      }`,
    };
  }

  if (/Invalid font file|unknown format/i.test(error)) {
    return {
      headline: `${face}: ${path.basename(src)} is not a font file.`,
      hint: `Its first bytes match no woff2, woff, ttf or otf signature. A Git LFS pointer, or an HTML error page saved under a font's name, both look exactly like this.`,
    };
  }

  if (/too large/i.test(error)) {
    return {
      headline: `${face}: ${path.basename(src)} is larger than the 10 MB limit.`,
      hint: `Only the metric tables are needed, so a subset or a woff2 build of the same font measures identically and downloads in a fraction of the time.`,
    };
  }

  const status = error.match(/^HTTP (\d+)/);
  if (status) {
    const isGoogle = /fonts\.(gstatic|googleapis)\.com/.test(src);
    return {
      headline: `${face}: ${src} returned HTTP ${status[1]}.`,
      hint: isGoogle
        ? `Versioned Google Fonts URLs expire every few months. Refresh the @font-face from ${GOOGLE_FONTS_CSS}?family=..., or self-host the file.`
        : `The URL is reachable but did not serve the font. Check it in a browser; a redirect to a login page fails the same way.`,
    };
  }

  if (/fetch failed|ENOTFOUND|ECONNREFUSED|timed out|aborted/i.test(error)) {
    return {
      headline: `${face}: ${src} could not be reached.`,
      hint: `FontShim downloads remote fonts to measure them, so this run needs network access to that host.`,
    };
  }

  if (/extract font metrics/i.test(error)) {
    return {
      headline: `${face}: the metrics in ${path.basename(src)} could not be read.`,
      hint: `The file was found and downloaded, but its metric tables would not parse. A truncated or corrupted file does this. Try re-exporting it.`,
    };
  }

  return { headline: `${face}: ${error}` };
}
