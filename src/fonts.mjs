/** The faces every professional PDF and HTML file embeds. Real obliques and
 * italics only: the stylesheet turns synthetic bold and italic off. */
import fs from 'node:fs/promises';
import path from 'node:path';
import { root } from './runtime.mjs';

export const documentFonts = [
  { family: 'Allo', file: 'assets/fonts/allo/AlloVariableFriendly.woff2', weight: '100 900', style: 'normal' },
  { family: 'Allo', file: 'assets/fonts/allo/Allo-Oblique.woff2', weight: '400', style: 'italic' },
  { family: 'Allo', file: 'assets/fonts/allo/Allo-MediumOblique.woff2', weight: '500', style: 'italic' },
  { family: 'Allo', file: 'assets/fonts/allo/Allo-SemiBoldOblique.woff2', weight: '600', style: 'italic' },
  { family: 'Allo', file: 'assets/fonts/allo/Allo-BoldOblique.woff2', weight: '700', style: 'italic' },
  { family: 'Crimson', file: 'assets/fonts/Crimson_Pro/CrimsonPro-VariableFont_wght.ttf', weight: '200 900', style: 'normal' },
  { family: 'Crimson', file: 'assets/fonts/Crimson_Pro/CrimsonPro-Italic-VariableFont_wght.ttf', weight: '200 900', style: 'italic' },
  { family: 'FragmentMono', file: 'assets/fonts/fragment-mono/FragmentMono-Regular.woff2', weight: '400', style: 'normal' },
  { family: 'FragmentMono', file: 'assets/fonts/fragment-mono/FragmentMono-Italic.woff2', weight: '400', style: 'italic' },
];

/** The faces a structured record embeds: static TrueType instances, because Chromium
 * writes variable and CFF fonts into a PDF as Type 3, which a print shop may refuse.
 * There is no italic here, and the stylesheet never asks for one. */
export const recordFonts = [
  { family: 'Allo', file: 'assets/fonts/allo-static/Allo-Regular.woff2', weight: '400', style: 'normal' },
  { family: 'Allo', file: 'assets/fonts/allo-static/Allo-Medium.woff2', weight: '500', style: 'normal' },
  { family: 'Allo', file: 'assets/fonts/allo-static/Allo-SemiBold.woff2', weight: '600', style: 'normal' },
  { family: 'Crimson', file: 'assets/fonts/Crimson_Pro/static/CrimsonPro-Regular.ttf', weight: '400', style: 'normal' },
  { family: 'Crimson', file: 'assets/fonts/Crimson_Pro/static/CrimsonPro-Medium.ttf', weight: '500', style: 'normal' },
  { family: 'FragmentMono', file: 'assets/fonts/fragment-mono/FragmentMono-Regular.woff2', weight: '400', style: 'normal' },
];

/** How those faces are named inside a PDF. Any other name is a system fallback. */
export const documentFaceNames = /^(Allo|CrimsonPro|FragmentMono)/;

export async function fontFaceCss(fonts = documentFonts) {
  const faces = await Promise.all(fonts.map(async ({ family, file, weight, style }) => {
    const format = path.extname(file) === '.ttf' ? 'truetype' : 'woff2';
    const bytes = (await fs.readFile(path.join(root, file))).toString('base64');
    return `@font-face{font-family:${family};src:url(data:font/${format === 'truetype' ? 'ttf' : 'woff2'};base64,${bytes}) format('${format}');font-weight:${weight};font-style:${style}}`;
  }));
  return faces.join('');
}
