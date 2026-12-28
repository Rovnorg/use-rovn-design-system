import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { besidePdf, root, localizeDocument } from './runtime.mjs';
import { validateProfessionalDocument } from './professional-model.mjs';
import { renderProfessionalHtml } from './professional-browser.mjs';
import { documentFonts, documentFaceNames } from './fonts.mjs';
const run = promisify(execFile);

/** Distinct PostScript names of the fonts embedded in a PDF, without subset tags. */
export async function embeddedFonts(pdf) {
  const { stdout } = await run('pdffonts', [pdf]);
  return [...new Set(stdout.split('\n').slice(2).map(line => line.split(/\s+/)[0].replace(/^[A-Z]{6}\+/, '')).filter(Boolean))].sort();
}

export async function requirePoppler(tools) {
  try { for (const tool of tools) await run(tool, ['-v']); }
  catch (error) { throw new Error(`Professional PDF verification requires Poppler ${tools.join(', ')}: ${error.message}`); }
}

/** Print one self-contained HTML file: load every face, run the page's own
 * checks, write PDF, HTML and optional page images, and name the fonts used.
 * `inspect` runs in the browser and returns { issues, ...report }. `settle` sees the
 * printed PDF and the page, fills in what only the print can tell (which page a
 * part landed on) and returns true when that changed the page. `check` returns what
 * is wrong with the finished PDF. A PDF with a fault is removed, and nothing else
 * has been written by then. */
export async function printDocument({ html, out, screenshots = false, warnings = [], rendererFiles, inspect, prepare, settle, check }) {
  await fs.mkdir(path.dirname(path.resolve(out)), { recursive: true });
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    const page = await browser.newPage({ viewport: { width: 1056, height: 816 }, deviceScaleFactor: 1 });
    const failures = [];
    page.on('pageerror', error => failures.push(error.message));
    await page.route('**/*', route => route.request().url().startsWith('data:') ? route.continue() : route.abort());
    await page.setContent(html, { waitUntil: 'load' });
    // Page margin boxes do not trigger a font load, so load every face explicitly;
    // otherwise a page number can print in a system fallback.
    await page.evaluate(async () => { await Promise.all([...document.fonts].map(face => face.load())); await document.fonts.ready; });
    // The inline report can run before embedded images have decoded.
    // Recheck only this asynchronous condition after load; retain every other issue.
    await page.evaluate(async () => { await Promise.all([...document.images].map(image => image.decode())); });
    await prepare?.(page);
    const report = await page.evaluate(inspect);
    report.warnings = [...warnings];
    if (failures.length || report.issues.length) throw new Error([...failures, ...report.issues].join('\n'));
    const print = () => page.pdf({ path: out, preferCSSPageSize: true, printBackground: true, tagged: true, outline: true, displayHeaderFooter: false });
    await print();
    for (let pass = 0; settle && await settle(page, out); pass++) {
      if (pass === 4) throw new Error('The page numbers printed in the document did not settle.');
      await print();
    }
    const faults = await check?.(out) ?? [];
    if (faults.length) { await fs.rm(out, { force: true }); throw new Error(faults.join('\n')); }
    await page.evaluate(() => document.querySelectorAll('script').forEach(node => node.remove()));
    const finalHtml = await page.content(); await fs.writeFile(besidePdf(out, '.html'), '<!doctype html>\n' + finalHtml.replace(/^<!DOCTYPE html>/i, ''));
    // Chromium's PDF page tree is authoritative for this route; a visual HTML sheet can span pages.
    const info = await run('pdfinfo', [out]);
    const pageCount = Number(info.stdout.match(/^Pages:\s+(\d+)$/m)?.[1]);
    if (!Number.isSafeInteger(pageCount) || pageCount < 1) throw new Error('pdfinfo did not return a valid page count.');
    report.embeddedFonts = await embeddedFonts(out);
    const fallback = report.embeddedFonts.filter(name => !documentFaceNames.test(name));
    if (fallback.length) report.warnings.push(`Some characters are missing from the document faces and were drawn in a system fallback: ${fallback.join(', ')}. Replace those characters or confirm the substitution.`);
    if (screenshots) {
      const dir = besidePdf(out, '-pages'); await fs.mkdir(dir, { recursive: true });
      for (const file of await fs.readdir(dir)) if (/^(?:page-\d+|\d{3})\.png$/.test(file)) await fs.unlink(path.join(dir, file));
      try {
        await run('pdftoppm', ['-png', '-r', '144', out, path.join(dir, 'page')]);
      } catch (error) { throw new Error(`PDF page screenshots require pdftoppm: ${error.message}`); }
      const files = (await fs.readdir(dir)).filter(file => /^page-\d+\.png$/.test(file)).sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]));
      if (files.length !== pageCount) throw new Error(`PDF screenshot count ${files.length} does not match PDF page count ${pageCount}.`);
      await Promise.all(files.map((file, index) => fs.rename(path.join(dir, file), path.join(dir, `${String(index + 1).padStart(3, '0')}.png`))));
    }
    const professionalSources = await Promise.all(rendererFiles.map(file => fs.readFile(path.join(root, file))));
    const result = { ...report, pageCount, chromiumVersion: browser.version(), pdf: path.resolve(out), professionalRendererHash: createHash('sha256').update(Buffer.concat(professionalSources)).digest('hex') };
    await fs.writeFile(besidePdf(out, '.qa.json'), JSON.stringify(result, null, 2) + '\n');
    return result;
  } finally { await browser?.close(); }
}

export async function renderProfessional(input, { out, screenshots = false, input: inputPath } = {}) {
  if (!out || path.extname(out).toLowerCase() !== '.pdf') throw new Error('Professional PDF output must end in .pdf.');
  await requirePoppler(['pdfinfo', 'pdffonts', ...(screenshots ? ['pdftoppm'] : [])]);
  const doc = await localizeDocument(validateProfessionalDocument(input), inputPath || out);
  const rendererFiles = ['src/professional-browser.mjs', 'src/professional-model.mjs', 'src/tokens.css', 'src/professional.css', 'src/professional-render.mjs', 'src/runtime.mjs', 'src/fonts.mjs', 'src/status.mjs', 'assets/brand/rovn-lockup.svg', ...documentFonts.map(face => face.file)];
  if (doc.intent.family === 'proposal') rendererFiles.push('src/proposal.css');
  return printDocument({
    html: await renderProfessionalHtml(doc), out, screenshots, rendererFiles,
    warnings: Object.keys(doc.footnotes).length ? ['Professional PDF renders supplied footnotes as linked endnotes. Use a supported Word or specialist route when page-associated footnotes are required.'] : [],
    inspect: () => {
      const result = window.ROVN_PROFESSIONAL_RESULT;
      result.issues = result.issues.filter(issue => issue !== 'Unreadable image');
      for (const image of document.images) if (!image.complete || !image.naturalWidth) result.issues.push('Unreadable image');
      return result;
    },
  });
}
