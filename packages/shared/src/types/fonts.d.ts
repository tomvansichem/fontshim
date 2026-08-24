/**
 * Neither `fontkit` nor `wawoff2` ships type declarations. Rather than pull in
 * a third-party package for them, only the surface FontShim actually calls is
 * declared here — narrow on purpose, so a wrong call is a compile error.
 */

declare module 'fontkit' {
  export interface Glyph {
    /** Advance width in font units, with the instance's HVAR deltas applied. */
    readonly advanceWidth: number;
    /** Combining marks carry no advance of their own and are skipped. */
    readonly isMark: boolean;
  }

  export interface VariationAxis {
    readonly name: string;
    readonly min: number;
    readonly default: number;
    readonly max: number;
  }

  export interface Font {
    readonly familyName: string;
    readonly unitsPerEm: number;
    /** Axis tag (`wght`, `wdth`, …) to its range. Empty for a static font. */
    readonly variationAxes: Record<string, VariationAxis>;
    glyphsForString(text: string): Glyph[];
    /** A new font with the given axis coordinates applied. Requires an sfnt source. */
    getVariation(settings: Record<string, number>): Font;
  }

  export function create(buffer: Uint8Array): Font;
}

declare module 'wawoff2' {
  /** WOFF2 to sfnt (TrueType/OpenType), including the transformed `glyf` table. */
  export function decompress(buffer: Uint8Array): Promise<Uint8Array>;
}
