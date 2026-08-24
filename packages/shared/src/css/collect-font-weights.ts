// @ts-ignore - css-tree types don't match exactly
import { parse, walk } from 'css-tree';
import { parseFontWeight } from './font-weight';

/**
 * Collect the weights a stylesheet actually asks for.
 *
 * A variable font declared `font-weight: 100 900` says nothing about which
 * weights a project renders, and a fallback face per axis step would be mostly
 * dead CSS. The ordinary rules do know: every `font-weight` outside a
 * `@font-face` block is a weight some element is set in.
 *
 * Only absolute weights count. `bolder` and `lighter` resolve against the
 * cascade and the `font` shorthand is not read, so a project that only ever
 * writes `font: bold 1rem Inter` returns nothing here and falls back to the
 * font's default instance — the same output as before variable support.
 */
export function collectFontWeights(css: string): number[] {
  const weights = new Set<number>();

  try {
    const ast = parse(css, {
      positions: false,
      parseAtrulePrelude: false,
      parseRulePrelude: false,
      parseValue: false,
      parseCustomProperty: false,
    });

    walk(ast, {
      visit: 'Declaration',
      enter(this: { atrule: { name: string } | null }, node: any) {
        if (node.property.toLowerCase() !== 'font-weight') {
          return;
        }
        // The @font-face descriptor describes the file, not what the page uses.
        if (this.atrule && this.atrule.name.toLowerCase() === 'font-face') {
          return;
        }

        const weight = parseFontWeight(node.value?.value ?? '');
        if (weight !== null) {
          weights.add(weight);
        }
      },
    });
  } catch (error) {
    console.warn('Failed to collect font weights:', error);
  }

  return [...weights].sort((first, second) => first - second);
}
