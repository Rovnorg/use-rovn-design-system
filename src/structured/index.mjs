/** Structured families: a JSON record with its own schema and rules, printed
 * through the same tokens, faces and PDF path as the narrative families. */
import fs from 'node:fs/promises';
import path from 'node:path';
import * as hireAudit from './hire-audit.mjs';
import * as revalidationBrief from './revalidation-brief.mjs';
import { asOfParts, banner, copyWarnings, esc, frameText, pageFrame, schemaProblems } from './common.mjs';
import { loadTrustedKeys, oneLine } from '../receipt.mjs';
import { fontFaceCss, recordFonts } from '../fonts.mjs';
import { inMargins, outside, overprinted, pdfDestinations, pdfPages } from '../pdf-pages.mjs';
import { printDocument, requirePoppler } from '../professional-render.mjs';
import { root } from '../runtime.mjs';

export const structuredFamilies = { 'hire-audit': hireAudit, 'revalidation-brief': revalidationBrief };
export const isStructured = document => Object.hasOwn(structuredFamilies, document?.kind);

/** Returns the document unchanged, or throws every problem found in it. */
export function validateStructured(document) {
  if (!isStructured(document)) throw new Error(`Unsupported structured family: ${oneLine(document?.kind)}.`);
  const found = schemaProblems(document.kind, document);
  // The remaining rules read the shape the schema has just established.
  if (!found.length) found.push(...structuredFamilies[document.kind].problems(document));
  if (found.length) throw new Error(`${document.kind} was refused:\n${found.map(problem => `- ${oneLine(problem)}`).join('\n')}`);
  return document;
}

const styles = ['src/tokens.css', 'src/professional.css', 'src/structured/structured.css'];
export async function renderStructuredHtml(document, { trustedKeys } = {}) {
  validateStructured(document);
  const asOf = asOfParts(document.asOf); const family = structuredFamilies[document.kind];
  const { title, running, body, receipt } = family.render(document, { trustedKeys: trustedKeys ?? await loadTrustedKeys() });
  // A field the schema allows and the page forgot to handle would print as one of these.
  const leak = body.match(/\bundefined\b|\bNaN\b|\[object |\bInvalid Date\b/)?.[0]; if (leak && !JSON.stringify(document).includes(leak)) throw new Error(`The page would print "${leak}".`);
  const [faces, logo, ...css] = await Promise.all([fontFaceCss(recordFonts), ...['assets/brand/rovn-lockup.svg', ...styles].map(file => fs.readFile(path.join(root, file), 'utf8'))]);
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>${faces}${css.join('')}${pageFrame(document, asOf, running)}</style></head><body class="structured family-${document.kind}${document.synthetic ? ' synthetic' : ''}">${banner(document, asOf)}<main>${body.replace('<!--lockup-->', () => `<div class="brandline">${logo}</div>`)}</main></body></html>`;
  return { html, title, running, receipt, asOf };
}

// Runs in the print layout, at the width of the printed text block.
function inspectLayout() {
  const issues = []; const width = document.documentElement.clientWidth;
  for (const anchor of document.querySelectorAll('a[href^="#"]')) if (!document.getElementById(anchor.getAttribute('href').slice(1))) issues.push(`Broken local link: ${anchor.getAttribute('href')}`);
  for (const node of document.querySelectorAll('main *')) {
    if (node.closest('svg')) continue; // the QR code's white border may hang into the page margin
    const box = node.getBoundingClientRect(); const name = node.id || node.className || node.tagName;
    if (box.width && (box.left < -1 || box.right > width + 1)) issues.push(`Horizontal overflow: ${name}`);
    if ((['TD', 'TH'].includes(node.tagName) || node.parentElement.tagName === 'TD') && node.scrollWidth > node.clientWidth + 1) issues.push(`Text wider than its cell: ${node.textContent.trim().slice(0, 60)}`);
    if (node.classList.contains('status') && !node.textContent.trim()) issues.push('A status has no word.');
  }
  return { version: 'structured-v1', issues: [...new Set(issues)], pageCount: 0 };
}

export const printMargin = { left: .65 * 72, right: .65 * 72, top: .74 * 72, bottom: .7 * 72 };
/** Write the page numbers that a reader needs beside a cross reference. */
async function pageNumbers(page, pdf) {
  return page.evaluate(pages => {
    let changed = false;
    for (const node of document.querySelectorAll('[data-page-of]')) {
      const number = pages[node.dataset.pageOf]; if (!number) throw new Error(`The PDF has no place named ${node.dataset.pageOf}.`);
      if (node.textContent !== `Page ${number}`) { node.textContent = `Page ${number}`; changed = true; }
    }
    return changed;
  }, await pdfDestinations(pdf));
}
const sorted = text => text.split(/\s+/).filter(Boolean).sort().join(' ');

export async function renderStructured(document, { out, screenshots = false, trustedKeys } = {}) {
  if (!out || path.extname(out).toLowerCase() !== '.pdf') throw new Error('Structured PDF output must end in .pdf.');
  await requirePoppler(['pdfinfo', 'pdffonts', 'pdftotext', ...(screenshots ? ['pdftoppm'] : [])]);
  const { html, running, receipt, asOf } = await renderStructuredHtml(document, { trustedKeys });
  // The printed pages are the product, so they are checked, not the layout alone.
  const check = async pdf => (await pdfPages(pdf)).flatMap((page, index, pages) => {
    const margin = inMargins(page, printMargin).map(word => word.text).join(' '); const frame = frameText(document, asOf, running, index + 1, pages.length).join(' ');
    return [
      ...outside(page, { left: printMargin.left, right: printMargin.right, top: 0, bottom: 0 }).map(word => `prints "${word.text}" outside the side margins.`),
      ...overprinted(page).map(fault => `${fault}.`),
      ...(sorted(margin) === sorted(frame) ? [] : [`should print "${frame}" in its margins and prints "${margin}".`]),
    ].map(fault => `Page ${index + 1}: ${fault}`);
  });
  const result = await printDocument({
    html, out, screenshots, warnings: copyWarnings(document), inspect: inspectLayout, settle: pageNumbers, check,
    prepare: async page => { await page.emulateMedia({ media: 'print' }); await page.setViewportSize({ width: 691, height: 919 }); },
    rendererFiles: [...styles, 'src/structured/index.mjs', 'src/structured/common.mjs', 'src/structured/text-rules.mjs', ...structuredFamilies[document.kind].files, 'src/professional-render.mjs', 'src/pdf-pages.mjs', 'src/fonts.mjs', 'src/status.mjs', 'assets/brand/rovn-lockup.svg', ...recordFonts.map(face => face.file)],
  });
  return { ...result, family: document.kind, documentId: document.documentId, synthetic: document.synthetic, receipt };
}
