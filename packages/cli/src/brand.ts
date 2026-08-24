import pc from 'picocolors';

/** The tagline shown next to the brand name, in both modes. */
export const TAGLINE = 'fallback CSS that keeps your layout still';

/**
 * "FontShim", coloured as a restrained two-stop gradient rather than one flat
 * colour — the one place the CLI allows itself some personality. Falls back
 * to plain bold text when the terminal has no colour support, same signal
 * picocolors itself uses everywhere else.
 */
export function brandName(): string {
  const label = 'FontShim';
  if (!pc.isColorSupported) {
    return pc.bold(label);
  }

  const from = [45, 212, 191]; // teal
  const to = [168, 85, 247]; // violet
  const lerp = (a: number, b: number, t: number) => Math.round(a + (b - a) * t);

  const gradient = [...label]
    .map((char, index) => {
      const t = index / (label.length - 1);
      const [r, g, b] = [lerp(from[0], to[0], t), lerp(from[1], to[1], t), lerp(from[2], to[2], t)];
      return `\x1b[1m\x1b[38;2;${r};${g};${b}m${char}`;
    })
    .join('');

  return `${gradient}\x1b[0m`;
}
