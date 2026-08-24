// @ts-ignore - css-tree types don't match exactly
import { parse, walk } from 'css-tree';
import { normalizeFontWeight, parseFontWeightRange, type FontWeightRange } from './font-weight';

export interface FontFaceDeclaration {
  fontFamily: string;
  /** The descriptor exactly as declared, range and all: `400`, `bold`, `100 900`. */
  fontWeight: string;
  /**
   * The weights this one face covers. A static face is a range of width zero;
   * a variable face declared `100 900` spans the whole axis.
   */
  fontWeightRange: FontWeightRange;
  fontStyle: string;
  fontDisplay: string;
  src: string[];
}

export interface ParseFontFaceResult {
  fontFaces: FontFaceDeclaration[];
  count: number;
}

/**
 * Parse @font-face declarations from CSS string
 */
export function parseFontFaces(css: string): ParseFontFaceResult {
  const fontFaces: FontFaceDeclaration[] = [];
  
  try {
    const ast = parse(css, {
      positions: false,
      parseAtrulePrelude: false,
      parseRulePrelude: false,
      parseValue: false,
      parseCustomProperty: false,
    });
    
    walk(ast, (node) => {
      if (node.type === 'Atrule' && node.name === 'font-face') {
        const fontFace = extractFontFace(node);
        if (fontFace) {
          fontFaces.push(fontFace);
        }
      }
    });
  } catch (error) {
    console.warn('Failed to parse CSS:', error);
  }
  
  return {
    fontFaces: deduplicateFontFaces(fontFaces),
    count: fontFaces.length,
  };
}

/**
 * Extract font face properties from an Atrule node
 */
function extractFontFace(node: any): FontFaceDeclaration | null {
  let fontFamily = '';
  let fontWeight = '400';
  let fontStyle = 'normal';
  let fontDisplay = 'swap';
  const src: string[] = [];
  
  if (!node.block || !node.block.children) {
    return null;
  }
  
  const children = node.block.children.toArray();
  
  for (const child of children) {
    if (child.type === 'Declaration') {
      const property = child.property.toLowerCase();
      const value = getDeclarationValue(child);
      
      switch (property) {
        case 'font-family':
          fontFamily = value.replace(/['"]/g, '');
          break;
        case 'font-weight':
          fontWeight = value;
          break;
        case 'font-style':
          fontStyle = value;
          break;
        case 'font-display':
          fontDisplay = value;
          break;
        case 'src':
          src.push(...extractSrcUrls(value));
          break;
      }
    }
  }
  
  if (!fontFamily) {
    return null;
  }
  
  return {
    fontFamily,
    fontWeight,
    // An unreadable descriptor is treated as regular, which is what a browser
    // does with `font-weight: potato`.
    fontWeightRange: parseFontWeightRange(fontWeight) ?? { min: 400, max: 400 },
    fontStyle,
    fontDisplay,
    src,
  };
}

/**
 * Get the string value from a Declaration node
 */
function getDeclarationValue(node: any): string {
  if (!node.value) {
    return '';
  }
  
  // If value is a Raw node directly
  if (node.value.type === 'Raw') {
    return node.value.value || '';
  }
  
  // If value has children
  if (!node.value.children) {
    return '';
  }
  
  const valueParts: string[] = [];
  const children = node.value.children.toArray();
  
  for (const child of children) {
    if (child.type === 'String') {
      valueParts.push(child.value);
    } else if (child.type === 'Identifier' || child.type === 'Number') {
      valueParts.push(child.name || child.value);
    } else if (child.type === 'Function') {
      // Reconstruct function call
      let funcStr = child.name + '(';
      const args = child.children?.toArray() || [];
      const argStrs: string[] = [];
      for (const arg of args) {
        if (arg.type === 'String') {
          argStrs.push(`"${arg.value}"`);
        } else if (arg.type === 'Raw') {
          argStrs.push(arg.value || arg.content || '');
        } else if (arg.type === 'Identifier') {
          argStrs.push(arg.name);
        }
      }
      funcStr += argStrs.join(', ') + ')';
      valueParts.push(funcStr);
    } else if (child.type === 'Raw') {
      valueParts.push(child.value || '');
    }
  }
  
  return valueParts.join(' ').trim();
}

/**
 * Split a `src` value on the commas that separate its entries.
 *
 * A plain `split(',')` cuts a data: URL in half — `url(data:font/woff2;base64,AAAA)`
 * carries commas of its own — and neither fragment then matches `url(...)`, so
 * the face silently loses its only source and is reported as having none.
 * Commas inside parentheses or quotes belong to the value, not to the list.
 */
function splitSrcEntries(srcValue: string): string[] {
  const parts: string[] = [];
  let current = '';
  let depth = 0;
  let quote: string | null = null;

  for (const character of srcValue) {
    if (quote) {
      if (character === quote) {
        quote = null;
      }
    } else if (character === '"' || character === "'") {
      quote = character;
    } else if (character === '(') {
      depth += 1;
    } else if (character === ')') {
      depth = Math.max(0, depth - 1);
    } else if (character === ',' && depth === 0) {
      parts.push(current.trim());
      current = '';
      continue;
    }
    current += character;
  }

  parts.push(current.trim());
  return parts.filter((part) => part !== '');
}

/**
 * Extract URLs from src property value
 */
function extractSrcUrls(srcValue: string): string[] {
  const urls: string[] = [];
  
  // If the value doesn't contain url() but is not empty, it might be already extracted URL
  if (srcValue.trim() !== '' && !srcValue.includes('url(') && !srcValue.includes('local(')) {
    // Already a URL (extracted by getDeclarationValue)
    urls.push(srcValue.trim());
    return urls.filter(url => url.trim() !== '');
  }
  
  // Handle complex src values with local() and url() combinations
  // Examples:
  // - local('Arial'), url("https://...") format("woff2")
  // - url("https://...") format("woff2"), local('Arial')
  // - local('sans-serif'), local('Arial'), local('Helvetica'), url("https://...") format("woff2")
  // - url("https://...") format("woff2")
  
  // One entry per comma that actually separates two sources.
  const srcParts = splitSrcEntries(srcValue);
  
  for (const part of srcParts) {
    // Skip local() references entirely
    if (part.startsWith('local(')) {
      continue;
    }
    
    // Process url() entries (may include format() after url)
    if (part.includes('url(')) {
      // Find the url() function and extract its content
      // This handles both: "url(...)" and "url(...) format(...)"
      const urlMatch = part.match(/url\(([^)]*)\)/i);
      if (urlMatch) {
        let urlContent = urlMatch[1].trim();
        
        // Remove surrounding quotes
        if ((urlContent.startsWith('"') && urlContent.endsWith('"')) ||
            (urlContent.startsWith("'") && urlContent.endsWith("'"))) {
          urlContent = urlContent.slice(1, -1);
        }
        
        // Handle cases where format() might be concatenated without space
        // e.g., url("...")format("woff2")
        // In this case, urlContent would be '"...")format("woff2'
        const firstQuoteIndex = urlContent.indexOf('"');
        if (firstQuoteIndex !== -1) {
          // Check if there's a closing quote before the format
          const closingQuoteIndex = urlContent.indexOf('"', firstQuoteIndex + 1);
          if (closingQuoteIndex !== -1) {
            // Extract just the URL inside quotes
            urlContent = urlContent.substring(firstQuoteIndex + 1, closingQuoteIndex).trim();
          }
        }
        
        if (urlContent) {
          urls.push(urlContent);
        }
      }
    }
  }
  
  // Filter out empty URLs
  return urls.filter(url => url.trim() !== '');
}

/**
 * Deduplicate font faces on family + weight + style.
 *
 * The weight is normalised first, so `bold` and `700` are recognised as the
 * same face rather than measured twice.
 */
function deduplicateFontFaces(fontFaces: FontFaceDeclaration[]): FontFaceDeclaration[] {
  const seen = new Set<string>();
  const unique: FontFaceDeclaration[] = [];
  
  for (const fontFace of fontFaces) {
    const key = `${fontFace.fontFamily}|${normalizeFontWeight(fontFace.fontWeight)}|${fontFace.fontStyle}`;
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(fontFace);
    }
  }
  
  return unique;
}