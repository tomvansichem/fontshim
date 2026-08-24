import path from 'path';
import { parseFontWeight, type GeneratedFamily, type ProofFamilyInput, type ProofSpecimen } from '@fontshim/shared';
import type { ProcessedFont } from './process-fonts';

/**
 * Where the proof page goes: beside the CSS, named after it.
 *
 * `src/styles/fontshim.css` -> `src/styles/fontshim-proof.html`. Derived rather
 * than asked, because the answer is never interesting and the two files are
 * only useful together.
 */
export function proofPathFor(cssPath: string): string {
  const directory = path.dirname(cssPath);
  const base = path.basename(cssPath).replace(/\.css$/i, '');
  return path.join(directory, `${base}-proof.html`);
}

/** Every distinct weight and style the family is actually set in, in the order met. */
function collectSpecimens(family: GeneratedFamily, faces: ProcessedFont[]): ProofSpecimen[] {
  // A variable family already knows the weights the project renders; they are
  // the whole reason it has more than one fallback face.
  if (family.weights.length > 0) {
    const style = faces[0]?.fontStyle || 'normal';
    return family.weights.map((weight) => ({ weight, style }));
  }

  const seen = new Set<string>();
  const specimens: ProofSpecimen[] = [];
  for (const face of faces) {
    const weight = parseFontWeight(face.fontWeight || '400') ?? 400;
    const style = face.fontStyle || 'normal';
    const key = `${weight}|${style}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    specimens.push({ weight, style });
  }
  return specimens.length > 0 ? specimens : [{ weight: 400, style: 'normal' }];
}

/**
 * Pair each generated family with the font files it was measured from.
 *
 * Only families that reached the CSS appear, and only faces that downloaded:
 * the page embeds the real files, so a face without bytes has nothing to show.
 */
export function buildProofInput(
  families: GeneratedFamily[],
  fonts: ProcessedFont[]
): ProofFamilyInput[] {
  const inputs: ProofFamilyInput[] = [];

  for (const family of families) {
    const faces = fonts.filter(
      (font) => font.fontFamily === family.fontFamily && font.downloadResult && !font.error
    );
    if (faces.length === 0) {
      continue;
    }

    inputs.push({
      family,
      faces: faces.map((face) => ({
        weight: face.fontWeight || '400',
        style: face.fontStyle || 'normal',
        data: face.downloadResult!.buffer,
        format: face.downloadResult!.format,
      })),
      specimens: collectSpecimens(family, faces),
    });
  }

  return inputs;
}

/** `1.2 MB`, for a line the user reads once and understands. */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${Math.round(bytes / 1024)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
