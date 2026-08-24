// @ts-ignore - css-tree types don't match exactly
import { parse, walk } from 'css-tree';

export interface UppercaseUsage {
  /** The selector exactly as written, e.g. ".badge, .tag". */
  selector: string;
  /** The family this rule sets, matched against a font FontShim measured. */
  fontFamily: string;
}

/**
 * Find rules that render one of FontShim's fonts as uppercase.
 *
 * `size-adjust` is calibrated against a frequency-weighted average over mixed-case
 * prose (Capsize's own method); capital letters are systematically wider than that
 * average, so uppercase text sits off the calibration in one direction, every
 * time — see the width-deviation benchmark referenced in AGENTS.md. There is no
 * CSS mechanism to apply a different override conditionally on rendered case, so
 * this is detected and reported, never corrected.
 *
 * Only a rule that declares `text-transform: uppercase` and `font-family`
 * *together* is reported. That is a single-rule syntactic check, not a full CSS
 * cascade resolution — a selector that inherits its font-family from a parent
 * rule is a real case this misses. A missed warning is the safer failure than a
 * guessed one: FontShim never claims to know something it cannot verify.
 */
export function detectUppercaseUsage(css: string, knownFamilies: string[]): UppercaseUsage[] {
  const known = new Set(knownFamilies.map((family) => family.toLowerCase()));
  const results: UppercaseUsage[] = [];

  try {
    const ast = parse(css, {
      positions: false,
      parseAtrulePrelude: false,
      parseRulePrelude: false,
      parseValue: false,
      parseCustomProperty: false,
    });

    walk(ast, (node: any) => {
      if (node.type !== 'Rule' || !node.block?.children) {
        return;
      }

      let isUppercase = false;
      let fontFamily: string | null = null;

      for (const child of node.block.children.toArray()) {
        if (child.type !== 'Declaration') {
          continue;
        }
        const property = child.property.toLowerCase();
        const value: string = child.value?.value ?? '';

        if (property === 'text-transform' && value.trim().toLowerCase() === 'uppercase') {
          isUppercase = true;
        }
        if (property === 'font-family') {
          fontFamily = (value.split(',')[0] ?? '').trim().replace(/^['"]|['"]$/g, '') || null;
        }
      }

      if (isUppercase && fontFamily && known.has(fontFamily.toLowerCase())) {
        results.push({
          selector: (node.prelude?.value ?? '').trim(),
          fontFamily,
        });
      }
    });
  } catch (error) {
    console.warn('Failed to scan for text-transform: uppercase:', error);
  }

  return results;
}
