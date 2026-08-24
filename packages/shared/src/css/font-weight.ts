/** The two keywords CSS defines as absolute weights. */
const KEYWORDS: Record<string, number> = {
  normal: 400,
  bold: 700,
};

/** A `font-weight` descriptor that names a range, as variable fonts declare it. */
export interface FontWeightRange {
  min: number;
  max: number;
}

/**
 * Read a single `font-weight` value.
 *
 * Returns `null` for anything that is not an absolute weight — `bolder`,
 * `lighter` and `inherit` all depend on the cascade, which a stylesheet scan
 * cannot resolve, and guessing one would put a fallback face at a weight the
 * project may never render.
 */
export function parseFontWeight(value: string): number | null {
  const token = value.trim().toLowerCase();
  if (token in KEYWORDS) {
    return KEYWORDS[token];
  }

  const weight = Number(token);
  if (!Number.isFinite(weight) || weight < 1 || weight > 1000) {
    return null;
  }
  return weight;
}

/**
 * Read a `@font-face` `font-weight` descriptor, which may name a range.
 *
 * `font-weight: 100 900` is the whole reason variable fonts need separate
 * treatment: one declaration covers every weight, so a single set of metrics
 * for it is wrong everywhere except at the default instance.
 */
export function parseFontWeightRange(value: string): FontWeightRange | null {
  const tokens = value.trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0 || tokens.length > 2) {
    return null;
  }

  const weights = tokens.map(parseFontWeight);
  if (weights.some((weight) => weight === null)) {
    return null;
  }

  const [first, second] = weights as number[];
  const min = Math.min(first, second ?? first);
  const max = Math.max(first, second ?? first);
  return { min, max };
}

/**
 * Normalise a `font-weight` descriptor for use as a deduplication key.
 *
 * Without this, `bold` and `700` read as two different faces of the same font,
 * and `100 900` compares by whitespace.
 */
export function normalizeFontWeight(value: string): string {
  const range = parseFontWeightRange(value);
  if (!range) {
    return value.trim().toLowerCase();
  }
  return range.min === range.max ? String(range.min) : `${range.min} ${range.max}`;
}
