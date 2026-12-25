#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';
import { createHash } from 'node:crypto';
import { loadInput } from '../src/input.mjs';
import { toProfessionalDocument, validateProfessionalDocument } from '../src/professional-model.mjs';
import { renderProfessional } from '../src/professional-render.mjs';
import { isStructured, renderStructured, structuredFamilies } from '../src/structured/index.mjs';
import { loadTrustedKeys, verifyFile } from '../src/receipt.mjs';
import { repeatedKey } from '../src/canonical-json.mjs';
import { documentIcons } from '../src/icons.mjs';
import { besidePdf, root, localizeDocument, serve, inlineAssets } from '../src/runtime.mjs';

const args = process.argv.slice(2); const input = args.shift();
const options = {}; for (let i = 0; i < args.length; i++) {
  if (['--out', '--prepare', '--title', '--author', '--dark-pages', '--family', '--layout', '--receipt-key'].includes(args[i])) {
    const key = args[i].slice(2); if (!args[i + 1] || args[i + 1].startsWith('--')) throw new Error('Missing value for ' + args[i]);
    options[key] = args[++i];
  }
  else if (args[i] === '--screenshots') options.screenshots = true;
  else throw new Error('Unknown argument: ' + args[i]);
}
if (!input) { console.log('Usage: npm run render -- document.md [--out output/pdf/document.pdf] [--prepare document.rovn.json] [--family memo|business-plan|report|board|proposal|legal|letter|sop|case-study|pricing] [--layout professional-v2|report-v1] [--screenshots]\n       npm run render -- record.json [--out output/pdf/record.pdf] [--receipt-key PUBLIC-KEY.json] [--screenshots]\nA record names its own family in "kind": hire-audit or revalidation-brief.'); process.exit(0); }
let browser, server;
try {
  const inputExtension = path.extname(input).toLowerCase();
  const defaultsAreLegacy = options.layout === 'report-v1';
  let doc = await loadInput(path.resolve(input), { defaultMetadata: defaultsAreLegacy });
  if (typeof doc.kind === 'string' && doc.schemaVersion !== 2 && !isStructured(doc)) throw new Error(`Unsupported record kind: ${doc.kind}. Use ${Object.keys(structuredFamilies).join(' or ')}.`);
  if (isStructured(doc)) {
    // A record is printed as supplied. Changing it here would also break its receipt.
    const refused = ['title', 'author', 'dark-pages', 'family', 'layout', 'prepare'].find(name => options[name] != null);
    if (refused) throw new Error(`--${refused} does not apply to a ${doc.kind} record. Change the record itself, then sign it again if it carries a receipt.`);
    const out = path.resolve(options.out || path.join('output/pdf', path.basename(input).replace(/\.[^.]+$/, '') + '.pdf'));
    // Read the text, not only the data in it: a repeated key shows a reader one value
    // and prints another. A file with a receipt must also pass the published check.
    const trustedKeys = await loadTrustedKeys(options['receipt-key'] ? [options['receipt-key']] : []);
    const bytes = await fs.readFile(path.resolve(input)); const twice = repeatedKey(bytes.toString('utf8'));
    if (twice != null) throw new Error(`The file has the key "${twice}" twice in one object, so its meaning is not certain.`);
    if (doc.receipt) doc = verifyFile(bytes, trustedKeys).document;
    const report = await renderStructured(doc, { out, screenshots: options.screenshots, trustedKeys });
    console.log(JSON.stringify({ pdf: out, family: report.family, pages: report.pageCount, warnings: report.warnings }, null, 2)); process.exit(0);
  }
  if (options['receipt-key']) throw new Error('--receipt-key applies only to a record with a receipt.');
  if (options.title) doc.metadata.title = options.title;
  if (options.author) doc.metadata.author = options.author;
  if (options['dark-pages'] != null) {
    if (!['on', 'off'].includes(options['dark-pages'])) throw new Error('--dark-pages must be on or off.');
    if (!doc.options) doc.options = {};
    doc.options.darkPages = options['dark-pages'] === 'on';
  }
  if (options.layout && !['report-v1', 'professional-v2'].includes(options.layout)) throw new Error('--layout must be report-v1 or professional-v2.');
  const extension = inputExtension;
  // Reusing a prepared file must not silently resurrect the retired amber design.
  // Historical reproduction is an explicit --layout report-v1 operation only.
  const useProfessional = options.layout !== 'report-v1';
  if (useProfessional) {
    if (options['dark-pages'] != null || doc.metadata.darkPages != null) throw new Error('dark pages are a report-v1 option and are not supported by professional-v2. Use --layout report-v1.');
    const source = doc.schemaVersion === 2 ? validateProfessionalDocument(doc) : toProfessionalDocument(doc, { intent: options.family ? { family: options.family } : doc.metadata.intent || {} });
    const professional = options.family && source.schemaVersion === 2 ? validateProfessionalDocument({ ...source, intent: { ...source.intent, family: options.family } }) : source;
    if (options.prepare) {
      const prepared = await localizeDocument(professional, input); await fs.mkdir(path.dirname(path.resolve(options.prepare)), { recursive: true });
      await fs.writeFile(options.prepare, JSON.stringify(prepared, null, 2) + '\n'); console.log('Prepared ' + options.prepare); process.exit(0);
    }
    const out = path.resolve(options.out || path.join('output/pdf', path.basename(input).replace(/\.[^.]+$/, '') + '.pdf'));
    const report = await renderProfessional(professional, { out, screenshots: options.screenshots, input });
    console.log(JSON.stringify({ pdf: out, family: report.family, pages: report.pageCount, warnings: report.warnings || [] }, null, 2)); process.exit(0);
  }
  if (options.family) throw new Error('--family requires a professional-v2 document route. Use Markdown, DOCX, schemaVersion: 2, or --layout professional-v2.');
  if (options.prepare) { doc = await localizeDocument(doc, input); await fs.mkdir(path.dirname(path.resolve(options.prepare)), { recursive: true }); await fs.writeFile(options.prepare, JSON.stringify(doc, null, 2) + '\n'); console.log('Prepared ' + options.prepare); process.exit(0); }
  const out = path.resolve(options.out || path.join('output/pdf', path.basename(input).replace(/\.[^.]+$/, '') + '.pdf'));
  if (path.extname(out).toLowerCase() !== '.pdf') throw new Error('--out must end in .pdf');
  await fs.mkdir(path.dirname(out), { recursive: true });
  doc = await localizeDocument(doc, input);
  if (JSON.stringify(doc).includes('data-status=')) throw new Error('Status marks are not supported by report-v1. Use the professional route.');
  const templates = JSON.parse(await fs.readFile(path.join(root, 'templates/report-v1/paper.json'), 'utf8'));
  const fonts = await fs.readFile(path.join(root, 'templates/report-v1/fonts.css'), 'utf8');
  const print = await fs.readFile(path.join(root, 'templates/report-v1/print.css'), 'utf8');
  const iconLicense = await fs.readFile(path.join(root, 'licenses/lucide.txt'), 'utf8');
  const payload = JSON.stringify({ document: doc, templates, icons: documentIcons(doc) }).replaceAll('<', '\\u003c');
  server = await serve(`<!doctype html><html lang="en"><head><!-- Lucide icon license\n${iconLicense}\n--><meta charset="utf-8"><style>${fonts}\n${print}</style></head><body><script>window.ROVN=${payload}</script><script type="module" src="/src/browser.js"></script></body></html>`);
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 816, height: 1056 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', response => { if (response.status() >= 400) errors.push(`Asset ${response.status()}: ${response.url()}`); });
  await page.route('**/*', route => route.request().url().startsWith(server.url) || route.request().url().startsWith('data:') ? route.continue() : route.abort());
  await page.goto(server.url);
  await page.waitForFunction(() => window.ROVN_DONE || window.ROVN_ERROR, null, { timeout: 60000 });
  const failure = await page.evaluate(() => window.ROVN_ERROR); if (failure) throw new Error(failure);
  await page.evaluate(async () => {
    const urls = [...new Set([...document.querySelectorAll('*')].map(n => getComputedStyle(n).backgroundImage).flatMap(s => [...s.matchAll(/url\("?([^"()]+)"?\)/g)].map(m => m[1])))];
    await Promise.all(urls.map(url => new Promise((resolve, reject) => { const im = new Image(); im.onload = resolve; im.onerror = () => reject(new Error('Missing image ' + url)); im.src = url; })));
  });
  if (errors.length) throw new Error(errors.join('\n'));
  const report = await page.evaluate(() => window.ROVN_RESULT);
  report.chromiumVersion = browser.version();
  report.templateManifestHash = createHash('sha256').update(await fs.readFile(path.join(root, 'templates/report-v1/manifest.json'))).digest('hex');
  await page.evaluate(title => { document.title = title; document.querySelectorAll('script').forEach(n => n.remove()); }, doc.metadata.title);
  const html = await inlineAssets(await page.content());
  await fs.writeFile(besidePdf(out, '.html'), '<!doctype html>\n' + html.replace(/^<!DOCTYPE html>/i, ''));
  await page.pdf({ path: out, preferCSSPageSize: true, printBackground: true, tagged: true, outline: true, displayHeaderFooter: false });
  if (options.screenshots) {
    const dir = besidePdf(out, '-pages'); await fs.mkdir(dir, { recursive: true });
    const all = page.locator('.page');
    for (let i = 0; i < await all.count(); i++) await all.nth(i).screenshot({ path: path.join(dir, `${String(i + 1).padStart(3, '0')}.png`) });
  }
  await fs.writeFile(besidePdf(out, '.qa.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify({ pdf: out, pages: report.pageCount, bodyPages: report.bodyPageCount, darkPages: report.darkBodyIndices.length, warnings: report.warnings }, null, 2));
} catch (error) { console.error(error.message); process.exitCode = 1; }
finally { await browser?.close(); await server?.close(); }
