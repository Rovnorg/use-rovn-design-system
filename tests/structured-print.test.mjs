/** What the structured families actually print: real PDF pages, real pixels, and
 * the same record in a browser at three widths. */
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { generateKeyPairSync } from 'node:crypto';
import jsQR from 'jsqr';
import { chromium } from 'playwright';
import { appearance, buildSamples, samples } from '../scripts/build-samples.mjs';
import { outside, pageText, pdfDestinations, pdfPages } from '../src/pdf-pages.mjs';
import { printDocument } from '../src/professional-render.mjs';
import { describeKey, signDocument } from '../src/receipt.mjs';
import { statusMarks } from '../src/status.mjs';
import { printMargin, renderStructured, renderStructuredHtml } from '../src/structured/index.mjs';
import { frameText, npiCheckDigitPasses } from '../src/structured/common.mjs';
import { rgb, tokens } from '../src/tokens.mjs';
import { briefs, changed, example, hireAudits } from './structured-inputs.mjs';

const run = promisify(execFile); const root = new URL('..', import.meta.url).pathname;
const cases = {}; let dir; let browser;
before(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'structured-')); browser = await chromium.launch({ headless: true });
  for (const [family, set] of [['audit', await hireAudits()], ['brief', await briefs()]]) for (const [size, document] of Object.entries(set)) {
    const name = `${family}-${size}`; const out = path.join(dir, `${name}.pdf`);
    const result = await renderStructured(document, { out }); const { html, asOf, running } = await renderStructuredHtml(document);
    cases[name] = { name, document, out, result, html, asOf, running, pages: await pdfPages(out) };
  }
});
after(async () => { await browser?.close(); await fs.rm(dir, { recursive: true, force: true }); });
const each = async use => { for (const item of Object.values(cases)) await use(item); };
/** One printed page as greys: { width, height, data }. */
async function greyPage(file, page, dpi) {
  const { stdout } = await run('pdftoppm', ['-gray', '-r', String(dpi), '-f', String(page), '-l', String(page), file], { encoding: 'buffer', maxBuffer: 256 * 1024 * 1024 });
  const header = stdout.subarray(0, 40).toString('latin1').match(/^P5\s+(\d+)\s+(\d+)\s+255\s/); assert.ok(header);
  return { width: Number(header[1]), height: Number(header[2]), data: stdout.subarray(header[0].length) };
}
const decodeQr = ({ width, height, data }) => { const pixels = new Uint8ClampedArray(width * height * 4); for (let i = 0; i < width * height; i++) { pixels.fill(data[i], i * 4, i * 4 + 3); pixels[i * 4 + 3] = 255; } return jsQR(pixels, width, height)?.data; };
// A word's box includes the ascent, so its middle decides which band it is in.
const inBody = (page, { top, bottom }) => (top + bottom) / 2 > printMargin.top && (top + bottom) / 2 < page.height - printMargin.bottom;
const lines = page => { const rows = []; for (const word of page.words.filter(word => inBody(page, word)).sort((a, b) => a.top - b.top || a.left - b.left)) { const row = rows.at(-1); if (row && Math.abs(row.middle - (word.top + word.bottom) / 2) < 3) row.words.push(word); else rows.push({ middle: (word.top + word.bottom) / 2, words: [word] }); } return rows.map(row => ({ ...row, text: row.words.sort((a, b) => a.left - b.left).map(word => word.text).join(' ') })); };

test('every PDF is tagged US Letter with only the three document faces, all embedded', () => each(async ({ name, out, pages, result }) => {
  const { stdout: info } = await run('pdfinfo', [out]);
  assert.match(info, /^Tagged:\s+yes$/m, name); assert.match(info, /^Page size:\s+612 x 792 pts \(letter\)$/m, name); assert.match(info, /^Title:\s+\S/m, name);
  for (const page of pages) assert.deepEqual([page.width, page.height], [612, 792], name);
  const fonts = (await run('pdffonts', [out])).stdout.trim().split('\n').slice(2); assert.ok(fonts.length > 2);
  for (const font of fonts) { assert.match(font, /^[A-Z]{6}\+(?:Allo|CrimsonPro|FragmentMono)/, `${name}: ${font}`); assert.match(font, /\s(yes)\s+yes\s+(yes|no)\s+\d+\s+\d+$/, `${name}: ${font}`); assert.match(font, / (?:CID )?TrueType /, `${name} is not print ready: ${font}`); }
  const { stdout: structure } = await run('pdfinfo', ['-struct', out], { maxBuffer: 64 * 1024 * 1024 });
  for (const tag of ['H1', 'H2', 'Table', 'TH', 'TD']) assert.match(structure, new RegExp(`^\\s*${tag}\\b`, 'm'), `${name} has no ${tag} tag`);
  assert.equal(result.pageCount, pages.length); assert.deepEqual(result.warnings, []);
}));

test('nothing crosses a margin, prints over other text or leaves a blank page, from the shortest record to the stress records', () => each(({ name, pages, document, asOf, running }) => {
  assert.ok(pages.length >= 3); if (name === 'audit-stress') assert.equal(document.facts.length, 60);
  pages.forEach((page, index) => {
    const at = `${name} page ${index + 1}`;
    assert.deepEqual(outside(page, { ...printMargin, top: 0, bottom: 0 }), [], at);
    const body = page.words.filter(word => inBody(page, word)); assert.ok(body.length >= 20, `${at} is almost empty`);
    // Whatever sits in the top and bottom margins is the page frame and nothing else.
    const frame = page.words.filter(word => !inBody(page, word)).map(word => word.text).join(' ');
    assert.ok(frame.length < 170, `${at} has body text in a margin: ${frame}`);
    const sorted = text => text.split(' ').sort().join(' '); assert.equal(sorted(frame), sorted(frameText(document, asOf, running, index + 1, pages.length).join(' ')), at);
    for (let a = 0; a < page.words.length; a++) for (let b = a + 1; b < page.words.length; b++) {
      const [one, two] = [page.words[a], page.words[b]]; const across = Math.min(one.right, two.right) - Math.max(one.left, two.left); if (across <= 1) continue;
      const down = Math.min(one.bottom, two.bottom) - Math.max(one.top, two.top); assert.ok(down < .6 * Math.min(one.bottom - one.top, two.bottom - two.top), `${at}: "${one.text}" prints over "${two.text}"`);
    }
  });
}));

test('every page carries the synthetic label, the document ID, the as-of time and page x of y', () => each(({ name, pages, document, asOf }) => pages.forEach((page, index) => {
  const frame = page.words.filter(word => !inBody(page, word)).map(word => word.text).join(' ');
  for (const text of ['Synthetic sample', 'No real person, facility or result', document.documentId, asOf.line, `Page ${index + 1} of ${pages.length}`]) assert.ok(frame.includes(text), `${name} page ${index + 1} does not print "${text}"`);
  assert.match(asOf.line, /^As of [A-Z][a-z]+ \d{1,2}, \d{4}, \d{1,2}:\d\d [AP]M [A-Z]{2,4}$/);
})));

test('no page ends on a heading, and a table that continues repeats its column heads', async () => {
  const page = await browser.newPage();
  await each(async ({ name, pages, html }) => {
    await page.setContent(html);
    const { headings, heads } = await page.evaluate(() => { const text = node => node.textContent.replace(/\s+/g, ' ').trim(); return { headings: [...document.querySelectorAll('.part>header h2,.part h3,.about h2,.lead-panel header,.band>h2,.decision-band h2,tr.group th,caption')].map(text), heads: [...document.querySelectorAll('thead tr')].map(row => [...row.children].flatMap(cell => [...cell.childNodes].map(text)).join(' ')) }; });
    pages.forEach((sheet, index) => {
      const body = lines(sheet).map(line => line.text).join(' ');
      for (const heading of headings) assert.ok(!body.endsWith(heading), `${name} page ${index + 1} ends on "${heading}"`);
      // A head can print on two lines, so its words are compared in any order.
      const words = value => value.split(' ').sort().join(' ');
      for (const head of heads) assert.notEqual(words(body.split(' ').slice(-head.split(' ').length).join(' ')), words(head), `${name} page ${index + 1} ends on the column heads "${head}"`);
    });
    // A page that holds rows of the long record table also prints its heads.
    const [holdsRows, needed] = name.startsWith('audit') ? [text => /\bsyn-[0-9a-z]/.test(text), ['Source', 'Method', 'Time checked', 'Evidence', 'Receipt ID']] : [text => /\bNPI \d{10}\b/.test(text), ['Due date', 'Submission', 'Basis', 'Owner']];
    const rows = pages.filter(sheet => holdsRows(pageText(sheet)));
    assert.ok(rows.length >= (name.endsWith('stress') ? 5 : 1), name);
    for (const sheet of rows) for (const text of needed) assert.ok(pageText(sheet).includes(text), `${name} page ${pages.indexOf(sheet) + 1} has rows without the head "${text}"`);
  });
  await page.close();
});

test('the page fits a phone, a tablet and a desktop screen without sideways scroll or clipped text', async () => {
  await each(async ({ name, html }) => {
    for (const width of [390, 768, 1280]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } }); await page.setContent(html); await page.evaluate(() => document.fonts.ready);
      const found = await page.evaluate(() => {
        const shown = node => node.getClientRects().length && !node.closest('thead') || (node.closest('thead') && getComputedStyle(node.closest('thead')).position !== 'absolute');
        const wide = document.documentElement.scrollWidth - document.documentElement.clientWidth; const problems = wide > 0 ? [`page is ${wide}px too wide`] : [];
        for (const node of document.querySelectorAll('body *')) {
          if (node.closest('svg') || !shown(node)) continue; const box = node.getBoundingClientRect();
          if (box.right > document.documentElement.clientWidth + 1 || (box.left < -1 && box.width)) problems.push(`outside: ${node.className || node.tagName}`);
          if (getComputedStyle(node).display !== 'inline' && node.scrollWidth > node.clientWidth + 1 && node.clientWidth) problems.push(`clipped: ${node.tagName} ${node.textContent.trim().slice(0, 40)}`);
        }
        const small = [...document.querySelectorAll('main *')].filter(node => [...node.childNodes].some(child => child.nodeType === 3 && child.data.trim()) && shown(node)).filter(node => parseFloat(getComputedStyle(node).fontSize) < 12).map(node => `${node.className || node.tagName} ${getComputedStyle(node).fontSize}`);
        return { problems: [...new Set(problems)], small: [...new Set(small)], label: document.querySelector('.screen-frame').innerText };
      });
      assert.deepEqual(found.problems, [], `${name} at ${width}`); assert.match(found.label, /Synthetic sample/);
      if (width === 390) assert.deepEqual(found.small, [], `${name} has text under 12px on a phone`);
      await page.close();
    }
  });
});

test('the QR code on the printed page decodes to the printed address, which is also the link', async () => {
  await each(async ({ name, out, pages, result, html }) => {
    if (!name.startsWith('audit')) { assert.ok(!html.includes('class="qr"')); return; }
    const number = pages.findIndex(page => page.words.some(word => word.text.startsWith('https://verify.rovn.to/'))) + 1; assert.ok(number, name);
    const words = pages[number - 1].words.map(word => word.text); const start = words.findIndex(word => word.startsWith('https://verify.rovn.to/'));
    let printed = ''; for (let index = start; /^(?:https:|[0-9a-f]+$)/.test(words[index]); index++) printed += words[index];
    assert.match(printed, /^https:\/\/verify\.rovn\.to\/v1\/public\/receipts\/[0-9a-f]{64}$/); assert.equal(printed, result.receipt.address);
    for (const dpi of [100, 150, 300]) assert.equal(decodeQr(await greyPage(out, number, dpi)), printed, `${name} at ${dpi} dpi`);
    const { stdout } = await run('pdfinfo', ['-url', out]); assert.ok(stdout.split('\n').filter(line => line.trim().endsWith(printed)).length >= 2, `${name} code and text are links`);
    assert.match(pageText(pages[number - 1]), /Receipt address/); assert.doesNotMatch(pageText(pages[number - 1]), /re-run/i); assert.match(pageText(pages[number - 1]), /this address holds no live record and will not run a check/);
  });
});

test('no page prints a dash, a banned word, a misspelt brand, a leaked value or a valid NPI', () => each(({ name, pages, html }) => {
  const spoken = [...html.replace(/<style>[\s\S]*?<\/style>/g, '').matchAll(/(?:aria-label|title|alt)="([^"]*)"|<title>([^<]*)</g)].map(match => match[1] ?? match[2]).join(' ');
  for (const [at, text] of [...pages.map((page, index) => [`page ${index + 1}`, pageText(page)]), ['labels', spoken]]) {
    assert.doesNotMatch(text, /[\u2012-\u2015]/, `${name} ${at}`); assert.doesNotMatch(text, /\b(?:free|forever)\b/i, `${name} ${at}`); assert.doesNotMatch(text, /\bRovn\b/, `${name} ${at}`);
    assert.doesNotMatch(text, /verified\s+by\s+r[oō]vn/i, `${name} ${at}`); assert.doesNotMatch(text, /\bundefined\b|\bnull\b|\bNaN\b|\[object|\{\{/, `${name} ${at}`);
    for (const number of text.match(/(?<![\w.])\d{10}(?!\w)/g) ?? []) assert.ok(!npiCheckDigitPasses(number), `${name} ${at} prints ${number}`);
  }
}));

test('no status is amber, every status keeps its word and mark, and the page stays white', async () => {
  const amber = Object.keys(tokens).filter(token => token.startsWith('amber')).map(token => `rgb(${rgb(token).join(', ')})`); const seen = new Set();
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await each(async ({ name, html }) => {
    await page.setContent(html);
    const found = await page.evaluate(() => {
      const style = (node, pseudo) => { const it = getComputedStyle(node, pseudo); return [it.color, it.backgroundColor, it.borderTopColor, it.borderLeftColor, it.outlineColor, it.textDecorationColor, it.fill]; };
      return { statuses: [...document.querySelectorAll('.status')].map(node => { const around = []; for (let at = node; at; at = at.parentElement) around.push(getComputedStyle(at).backgroundColor); return { state: node.className.replace('status status-', ''), word: node.textContent.trim(), mark: getComputedStyle(node, '::before').content, colours: [...style(node), ...style(node, '::before'), ...[...node.querySelectorAll('*')].flatMap(child => style(child))], around }; }),
        fills: [...new Set([document.documentElement, ...document.querySelectorAll('body,body *')].map(node => getComputedStyle(node).backgroundColor))] };
    });
    assert.ok(found.statuses.length >= 2, name);
    for (const status of found.statuses) {
      seen.add(status.state); assert.ok(status.word, name); assert.ok(status.mark.startsWith(`"${statusMarks[status.state]}"`), `${status.state} ${status.mark}`);
      for (const colour of status.colours) assert.ok(!amber.includes(colour), `${name} ${status.word} uses ${colour}`);
      for (const colour of status.around) assert.ok(['rgba(0, 0, 0, 0)', 'rgb(255, 255, 255)'].includes(colour), `${name} ${status.word} sits on ${colour}`);
    }
    // Only white, nothing, and the solid ink of a chart fill.
    for (const colour of found.fills) assert.ok(['rgba(0, 0, 0, 0)', 'rgb(255, 255, 255)', `rgb(${rgb('ink').join(', ')})`].includes(colour), `${name} fills with ${colour}`);
  });
  assert.deepEqual([...seen].sort(), Object.keys(statusMarks).sort()); await page.close();
});

test('a black and white print keeps all text readable and the two chart fills apart', async () => {
  const luminance = grey => { const value = grey / 255; return value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4; };
  const contrast = (a, b) => { const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (high + .05) / (low + .05); };
  const grey = colour => { const [r, g, b] = colour.match(/[\d.]+/g).map(Number); return .299 * r + .587 * g + .114 * b; };
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await each(async ({ name, html }) => {
    await page.setContent(html);
    const pairs = await page.evaluate(() => { const found = new Set(); for (const node of document.querySelectorAll('body *')) { if (![...node.childNodes].some(child => child.nodeType === 3 && child.data.trim()) || !node.getClientRects().length) continue; let at = node; while (at && getComputedStyle(at).backgroundColor === 'rgba(0, 0, 0, 0)') at = at.parentElement; found.add(JSON.stringify([getComputedStyle(node).color, at ? getComputedStyle(at).backgroundColor : 'rgb(255, 255, 255)'])); } return [...found].map(JSON.parse); });
    for (const [colour, behind] of pairs) assert.ok(contrast(grey(colour), grey(behind)) >= 4.5, `${name}: ${colour} on ${behind} is ${contrast(grey(colour), grey(behind)).toFixed(2)} in grey`);
  });
  await page.close();
  // Measured on the printed page itself: the legend swatches and the text beside them.
  const { out, pages } = cases['brief-typical']; const dpi = 200; const scale = dpi / 72;
  const number = pages.findIndex(sheet => pageText(sheet).includes('Measured amounts')) + 1; const raster = await greyPage(out, number, dpi); const words = pages[number - 1].words;
  const swatch = after => { const word = words.find((item, index) => item.text === after && words[index + 1]?.text === 'amounts'); const middle = Math.round((word.top + word.bottom) / 2 * scale); let total = 0; let count = 0; for (let y = middle - 5; y < middle + 5; y++) for (let x = Math.round((word.left - 20) * scale); x < Math.round((word.left - 9) * scale); x++) { total += raster.data[y * raster.width + x]; count++; } return total / count; };
  const [solid, hatched] = [swatch('Measured'), swatch('Modeled')];
  assert.ok(solid < 60, `solid ${solid}`); assert.ok(hatched > 110 && hatched < 235, `hatched ${hatched}`); assert.ok(hatched - solid > 80);
  let white = 0; for (const value of raster.data) if (value === 255) white++; assert.ok(white / raster.data.length > .8, 'the page is white');
});

test('unsigned, signed, missing and not applicable are each printed as themselves', () => {
  const text = name => cases[name].pages.map(pageText).join(' '); const [physician, nurse] = [text('audit-typical'), text('audit-nurse')];
  assert.match(physician, /Human approval ! Unsigned|! Unsigned/); assert.match(physician, /No person has approved this hire\./); assert.match(physician, /Authority at this site Decision|Authority at this site/);
  assert.doesNotMatch(nurse, /Unsigned|No person has approved/); assert.match(nurse, /Morgan Placeholder/); assert.match(nurse, /○ Deferred/);
  assert.match(nurse, /! Missing/); assert.match(nurse, /\/ Not applicable/); assert.doesNotMatch(physician, /! Missing/); 
  // A large status prints its mark and its word as separate runs, so they are matched by place.
  const marks = (name, word) => cases[name].pages.flatMap(page => page.words.filter(item => item.text.replace(',', '') === word).flatMap(item => page.words.filter(mark => Object.values(statusMarks).includes(mark.text) && mark.right <= item.left + 1 && item.left - mark.right < 12 && Math.min(mark.bottom, item.bottom) - Math.max(mark.top, item.top) > 4).map(mark => mark.text)));
  // The check mark is kept for a fact read at its source.
  assert.deepEqual(marks('audit-typical', 'Cleared'), ['●']); assert.deepEqual(marks('audit-typical', 'Yes'), ['●']); assert.deepEqual(new Set(marks('audit-short', 'Approved')), new Set(['●'])); assert.ok(marks('audit-typical', 'Checked').every(mark => mark === '✓'));
  assert.match(nurse, /○ Pending/);
  assert.match(physician, /No estimate given No basis was supplied\.|No estimate given/); assert.match(physician, /7 to 10 days/);
  assert.match(text('brief-typical'), /A blank or TBD date does not establish exemption or compliance\./);
  // What to decide, then what is exposed, then what is true, all on the first page.
  assert.match(pageText(cases['brief-typical'].pages[0]), /What needs[\s\S]*a decision[\s\S]*What is[\s\S]*exposed[\s\S]*What is true/);
  assert.match(text('brief-typical'), /70 days controllable \+ 20 days external hold = 90 days/);
});

test('a record that is not synthetic prints without the sample label and says the address was not confirmed', async () => {
  const { privateKey } = generateKeyPairSync('ed25519'); const key = describeKey(privateKey, 'EXAMPLE-KEY');
  const npi = Array.from({ length: 10 }, (_, digit) => `199999999${digit}`).find(npiCheckDigitPasses);
  const real = signDocument(changed(await example('hire-audit-physician'), copy => { copy.synthetic = false; delete copy.aboutThisSample; copy.documentId = 'EXAMPLE-0001'; copy.clinician.npi = npi; copy.receiptLink.status = 'not_confirmed'; }), { privateKey, keyName: 'EXAMPLE-KEY', signedAt: '2026-12-14T23:00:00Z' });
  const out = path.join(dir, 'real.pdf');
  await assert.rejects(renderStructured(real, { out }), /No trusted public key named EXAMPLE-KEY/);
  await renderStructured(real, { out, trustedKeys: [key] }); const text = (await pdfPages(out)).map(pageText).join(' ');
  assert.doesNotMatch(text, /\bsynthetic\b|\bsample\b|test key/i); assert.match(text, /This address was not confirmed to be live when this document was made\./); assert.ok(text.includes('EXAMPLE-0001'));
});

test('the command line renders a record and refuses options that would change it', async () => {
  const render = async (...args) => { try { return { code: 0, ...await run(process.execPath, [path.join(root, 'scripts/render.mjs'), ...args], { cwd: root }) }; } catch (error) { return error; } };
  const out = path.join(dir, 'cli.pdf'); const good = await render('examples/professional/revalidation-brief.json', '--out', out);
  assert.equal(good.code, 0, good.stderr); assert.equal(JSON.parse(good.stdout).family, 'revalidation-brief'); assert.ok((await fs.stat(out)).size > 1000);
  for (const [option, value] of [['--title', 'X'], ['--author', 'X'], ['--family', 'memo'], ['--layout', 'report-v1'], ['--dark-pages', 'on'], ['--prepare', path.join(dir, 'x.json')]]) { const bad = await render('examples/professional/hire-audit-nurse.json', option, value); assert.equal(bad.code, 1); assert.match(bad.stderr, new RegExp(`${option} does not apply`)); }
  const unknown = path.join(dir, 'unknown.json'); await fs.writeFile(unknown, '{"kind":"scorecard"}'); assert.match((await render(unknown)).stderr, /Unsupported record kind: scorecard/);
});

test('the PDFs in samples/ are what the examples render today', async () => {
  const fresh = path.join(dir, 'samples'); await buildSamples(fresh);
  assert.deepEqual((await fs.readdir(path.join(root, 'samples'))).filter(file => file.endsWith('.pdf')).sort(), samples.map(name => `${name}.pdf`).sort());
  for (const name of samples) assert.deepEqual((await pdfPages(path.join(root, 'samples', `${name}.pdf`))).map(page => page.words), (await pdfPages(path.join(fresh, `${name}.pdf`))).map(page => page.words), `${name}.pdf is stale. Run npm run samples.`);
  // The same words can carry another colour, logo, link or face.
  for (const name of samples) { const [kept, now] = await Promise.all([path.join(root, 'samples'), fresh].map(folder => appearance(path.join(folder, `${name}.pdf`)))); for (const part of Object.keys(now)) assert.deepEqual(kept[part], now[part], `${name}.pdf has stale ${part}. Run npm run samples.`); }
  // Building again changes no byte.
  const before = await Promise.all(samples.map(name => fs.readFile(path.join(fresh, `${name}.pdf`)))); assert.deepEqual((await buildSamples(fresh)).map(({ changed }) => changed), [false, false, false]);
  for (const [index, name] of samples.entries()) assert.ok(before[index].equals(await fs.readFile(path.join(fresh, `${name}.pdf`))), name);
});

test('printed text is at least 8pt and running text at least 9.5pt', async () => {
  const page = await browser.newPage({ viewport: { width: 691, height: 919 } }); await page.emulateMedia({ media: 'print' });
  await each(async ({ name, html }) => {
    await page.setContent(html); await page.evaluate(() => document.fonts.ready);
    const found = await page.evaluate(() => {
      const points = node => Math.round(parseFloat(getComputedStyle(node).fontSize) * 75) / 100; const holdsText = node => [...node.childNodes].some(child => child.nodeType === 3 && child.data.trim());
      const all = [...document.querySelectorAll('main *')].filter(node => !node.closest('svg') && node.getClientRects().length && holdsText(node));
      const body = all.filter(node => node.matches('p,li,dd') && !node.closest('table') && !node.matches('.kind,.reader,.meaning,.rests,.legend,.mono') && !node.closest('.counts,.legend,.hashes,.rests,.mono,.timeline'));
      const list = (nodes, limit) => [...new Set(nodes.filter(node => points(node) < limit).map(node => `${node.tagName}.${node.className} ${points(node)}pt ${node.textContent.trim().slice(0, 40)}`))];
      return { small: list(all, 8), body: list(body, 9.5), counted: body.length };
    });
    assert.deepEqual(found.small, [], name); assert.deepEqual(found.body, [], name); assert.ok(found.counted >= 8, name);
    for (const [, size] of html.matchAll(/@(?:top|bottom)-[a-z]+\{[^}]*?font:\d+ ([\d.]+)pt/g)) assert.ok(Number(size) >= 8, `${name} margin text`);
  });
  await page.close();
});

test('every page after the first names the record it belongs to', () => {
  const frame = ({ pages }, index) => pages[index].words.filter(word => !inBody(pages[index], word)).map(word => word.text).join(' ');
  for (const [name, line] of [['audit-typical', 'Marisol Testcase, hire audit, SYN-HA-2026-0142'], ['audit-nurse', 'Nellie Fixture, hire audit, SYN-HA-2026-0157'], ['brief-typical', 'Example Ridge Health, revalidation brief, SYN-RB-2026-0031'], ['audit-stress', 'Maximiliana Wilhelmina…, SYN-STRESS-DOCUMENT-ID-2026-0001']]) {
    assert.ok(cases[name].pages.length > 1); cases[name].pages.slice(1).forEach((_, index) => assert.ok(frame(cases[name], index + 1).includes(line), `${name} page ${index + 2}: ${frame(cases[name], index + 1)}`));
  }
});

test('a short table stays on one page, and a long one never strands a single row', async () => {
  const at = (pages, text) => pages.findIndex(page => pageText(page).includes(text)); const last = (pages, text) => pages.findLastIndex(page => pageText(page).includes(text));
  for (const name of ['audit-short', 'audit-typical', 'audit-nurse', 'audit-stress']) { const { pages } = cases[name]; const start = last(pages, 'Conditional offer'); assert.ok(start >= 0); if (name !== 'audit-stress') assert.equal(last(pages, 'Dispute window'), start, `${name} splits the background timeline`); }
  const { document, pages } = cases['brief-typical']; const rules = document.rules.map(({ citation }) => last(pages, citation.text)); assert.equal(new Set(rules).size, 1, `rules are on pages ${rules}`);
  // The ID gutter of the two long tables, page by page.
  for (const [name, id, head, count] of [['audit-typical', /^F\d+$/, 'Valid until', 16], ['audit-nurse', /^F\d+$/, 'Valid until', 8], ['audit-stress', /^F\d+$/, 'Valid until', 60], ['brief-typical', /^E\d+$/, 'Submission', 12], ['brief-stress', /^E\d+$/, 'Submission', 60]]) {
    const rows = cases[name].pages.filter(page => pageText(page).includes(head)).map(page => { const top = Math.min(...page.words.filter((word, index) => word.text === head.split(' ')[0] && (!head.includes(' ') || page.words.some(next => next.text === 'until' && Math.abs(next.top - word.top) < 1))).map(word => word.top)); return page.words.filter(word => id.test(word.text) && word.left < printMargin.left + 4 && word.top > top).length; }).filter(Boolean); // the head's word can stand alone in another table
    assert.equal(rows.reduce((sum, value) => sum + value, 0), count, `${name} ${rows}`); assert.ok(rows.length === 1 || Math.min(rows.at(0), rows.at(-1)) >= 2, `${name} strands a row: ${rows}`);
  }
  assert.equal(at(pages, 'What needs'), 0);
});

test('a page number printed beside a decision is the page that decision is on', async () => {
  for (const name of ['brief-short', 'brief-typical', 'brief-stress']) {
    const { document, pages, out } = cases[name]; const places = await pdfDestinations(out); const text = pages.map(pageText).join(' ');
    for (const { id } of document.decisions) {
      const row = pages.findIndex(page => page.words.some(word => word.text === id)); assert.ok(row >= 0, `${name} ${id}`);
      assert.ok(places[id] > row + 1, `${name} ${id}`); assert.ok(pages[places[id] - 1].words.some(word => word.text === id), `${name} ${id} is not on page ${places[id]}`); assert.ok(text.includes(`Page ${places[id]}`), `${name} ${id}`);
    }
    assert.equal((text.match(/Page \d+\b(?! of)/g) ?? []).length, document.decisions.length, name);
  }
});

test('the ink panel on page one reaches the edge of the text block and stops there', async () => {
  const dpi = 300;
  for (const [name, marker] of [['audit-typical', 'approved'], ['audit-nurse', 'reports'], ['brief-typical', 'decision']]) {
    const { out, pages } = cases[name]; const raster = await greyPage(out, 1, dpi); const word = pages[0].words.find(item => item.text === marker); const y = Math.round((word.top + word.bottom) / 2 / 72 * dpi); const edge = Math.round((612 - printMargin.right) / 72 * dpi);
    const row = raster.data.subarray(y * raster.width, (y + 1) * raster.width);
    assert.ok(row[edge - 4] < 40, `${name}: ${row[edge - 4]} inside the edge`); assert.ok(row[edge + 4] > 250, `${name}: ${row[edge + 4]} outside the edge`);
  }
});

test('the printed check command passes on the file it describes', async () => {
  const { privateKey } = generateKeyPairSync('ed25519'); const key = describeKey(privateKey, 'EXAMPLE-KEY'); const publicFile = path.join(dir, 'public-key.json'); await fs.writeFile(publicFile, JSON.stringify(key));
  const ownFile = path.join(dir, 'own.json'); const own = signDocument(await example('hire-audit-nurse'), { privateKey, keyName: 'EXAMPLE-KEY', signedAt: '2026-12-17T17:55:00Z' }); await fs.writeFile(ownFile, `${JSON.stringify(own, null, 2)}\n`);
  for (const [document, file, trustedKeys] of [[cases['audit-nurse'].document, path.join(root, 'examples/professional/hire-audit-nurse.json')], [own, ownFile, [key]]]) {
    const out = path.join(dir, 'printed.pdf'); await renderStructured(document, { out, trustedKeys }); const text = (await pdfPages(out)).map(pageText).join(' ');
    const command = text.match(/node (scripts\/verify-receipt\.mjs FILE\.json(?: --key PUBLIC-KEY\.json)?)/)[1]; assert.equal(command.includes('--key'), Boolean(trustedKeys));
    const { stdout } = await run(process.execPath, command.split(' ').map(part => part === 'FILE.json' ? file : part === 'PUBLIC-KEY.json' ? publicFile : part), { cwd: root });
    assert.match(stdout, /^Unchanged since it was signed\./); assert.ok(text.includes(stdout.match(/Payload SHA-256 ([0-9a-f]{64})/)[1]), 'the page prints the hash the command prints');
  }
});

test('a record says that the service answered or that a re-run was seen only when it was', async () => {
  const { privateKey } = generateKeyPairSync('ed25519'); const key = describeKey(privateKey, 'EXAMPLE-KEY'); const npi = Array.from({ length: 10 }, (_, digit) => `199999999${digit}`).find(npiCheckDigitPasses);
  const text = async (status, checkedAt) => { const document = signDocument(changed(await example('hire-audit-physician'), copy => { copy.synthetic = false; delete copy.aboutThisSample; copy.clinician.npi = npi; copy.receiptLink = { status, checkedAt }; }), { privateKey, keyName: 'EXAMPLE-KEY', signedAt: '2026-12-14T23:00:00Z' }); return (await renderStructuredHtml(document, { trustedKeys: [key] })).html.replace(/<style>[\s\S]*?<\/style>|<[^>]+>/g, ' ').replace(/\s+/g, ' '); };
  const at = '2026-12-14T15:45:00-07:00';
  for (const [status, time] of [['not_confirmed', null], ['service_answered', at]]) { const found = await text(status, time); assert.match(found, /Receipt address/); assert.doesNotMatch(found, /re-run/i); assert.doesNotMatch(found, /This address opened/); }
  assert.match(await text('rerun_seen', at), /One click re-run for the medical staff office/);
  await assert.rejects(text('service_answered', '2026-12-14T17:00:00-07:00'), /later than the signature/); await assert.rejects(text('service_answered', null), /null unless it was/);
});

test('a refused page leaves no file behind', async () => {
  const folder = await fs.mkdtemp(path.join(dir, 'refused-')); const { html } = cases['brief-short'];
  const options = { html, out: path.join(folder, 'x.pdf'), screenshots: true, inspect: () => ({ version: 'test', issues: [], pageCount: 0 }), rendererFiles: ['src/tokens.css'] };
  await assert.rejects(printDocument({ ...options, check: async () => ['Page 1: a fault.'] }), /Page 1: a fault/); assert.deepEqual(await fs.readdir(folder), []);
  await assert.rejects(printDocument({ ...options, inspect: () => ({ version: 'test', issues: ['A layout fault.'], pageCount: 0 }) }), /A layout fault/); assert.deepEqual(await fs.readdir(folder), []);
});
