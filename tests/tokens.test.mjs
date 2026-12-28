import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';
import { tokens, rgb } from '../src/tokens.mjs';
import { statusMarks, validateStatusMarkup } from '../src/status.mjs';
import { validateProfessionalDocument, professionalFamilies } from '../src/professional-model.mjs';
import { renderProfessionalHtml } from '../src/professional-browser.mjs';
import { renderProfessional } from '../src/professional-render.mjs';
import { renderOffice, validateOfficeDocument } from '../src/office.mjs';
const run = promisify(execFile);
const JSZip = createRequire(import.meta.url)('jszip');
const read = file => fs.readFile(new URL(`../${file}`, import.meta.url), 'utf8');
const document = (blocks, family = 'report') => validateProfessionalDocument({ schemaVersion: 2, kind: 'document', metadata: { title: 'Synthetic specimen' }, intent: { family }, sections: [{ title: 'Supplied evidence', blocks }] });
const contrast = (a, b) => {
  const luminance = channels => { const c = channels.map(v => v / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * c[0] + .7152 * c[1] + .0722 * c[2]; };
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (high + .05) / (low + .05);
};
const amberNames = Object.keys(tokens).filter(name => name.startsWith('amber'));
const statusNames = Object.keys(tokens).filter(name => name.startsWith('status-'));
const statusSpan = (state, word) => `<span data-status="${state}">${word}</span>`;
const everyStatus = Object.keys(statusMarks).map(state => statusSpan(state, `Word for ${state}`));

test('the approved colour values live in the tokens file and nowhere else in the professional route', async () => {
  const approved = { ink: '#111318', secondary: '#454B57', muted: '#606775', ground: '#F3F4F6', surface: '#FFFFFF', quiet: '#F8F9FA', field: '#F4F5F7', hairline: 'rgb(17 19 24 / .08)', 'amber-text': '#8C4E0B', amber: '#EB9431', 'amber-tint': '#FDF2E4', 'status-checked': '#11633B', 'status-blocked': '#A82420' };
  for (const [name, value] of Object.entries(approved)) assert.equal(tokens[name], value, name);
  const literalColour = /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|oklch)\(|(['"])[0-9A-F]{6}\1/i;
  for (const file of ['src/professional.css', 'src/proposal.css', 'src/professional-render.mjs', 'src/office.mjs', 'src/status.mjs', 'src/qr.mjs', ...['structured.css', 'common.mjs', 'index.mjs', 'hire-audit.mjs', 'revalidation-brief.mjs', 'text-rules.mjs'].map(file => `src/structured/${file}`)]) {
    assert.doesNotMatch(await read(file), literalColour, `${file} hard codes a colour`);
  }
  assert.doesNotMatch((await read('src/professional-browser.mjs')).replaceAll('&#39;', ''), literalColour);
  for (const file of ['src/professional.css', 'src/proposal.css', 'src/structured/structured.css']) {
    const css = await read(file);
    assert.doesNotMatch(css, /\b(?:Inter|Allo|Crimson|FragmentMono)\b(?!\s+draws)/, `${file} names a face instead of a font token`);
    for (const [, name] of css.matchAll(/var\(--([\w-]+)\)/g)) assert.ok(name === 'gutter' || tokens[name], `${file} uses undefined --${name}`);
  }
  // The standalone SVG is placed in Office files, so it carries literal values that must match the tokens.
  const fills = [...(await read('assets/brand/rovn-lockup.svg')).matchAll(/class="([\w-]+)" fill="(#[0-9A-F]{6})"/g)].map(match => match.slice(1));
  assert.deepEqual(fills, [['brand-wordmark', tokens.ink], ['brand-symbol', tokens.amber]]);
});

test('text, amber and status colours stay readable on every surface they may sit on', () => {
  for (const surface of ['surface', 'ground', 'quiet', 'field']) {
    for (const name of ['ink', 'secondary', 'muted', 'amber-text', ...statusNames]) assert.ok(contrast(rgb(name), rgb(surface)) >= 4.5, `${name} on ${surface}`);
  }
  for (const name of ['ink', 'secondary', 'amber-text']) assert.ok(contrast(rgb(name), rgb('amber-tint')) >= 4.5, `${name} on amber tint`);
  for (const name of ['on-ink', 'amber']) assert.ok(contrast(rgb(name), rgb('ink')) >= 4.5, `${name} on ink`);
});

test('no status token or status rule is amber, and every state has its own mark and token', async () => {
  assert.deepEqual(Object.keys(statusMarks).map(state => `status-${state}`).sort(), [...statusNames].sort());
  assert.equal(new Set(Object.values(statusMarks)).size, Object.keys(statusMarks).length);
  for (const name of statusNames) {
    assert.ok(!amberNames.some(amber => String(rgb(amber)) === String(rgb(name))), name);
    assert.doesNotMatch(tokens[name], /amber/);
    const [r, g, b] = rgb(name); const max = Math.max(r, g, b); const chroma = max - Math.min(r, g, b);
    const hue = chroma ? (max === r ? ((g - b) / chroma + 6) % 6 : max === g ? (b - r) / chroma + 2 : (r - g) / chroma + 4) * 60 : 0;
    assert.ok(chroma < 24 || hue < 15 || hue > 65, `${name} reads as amber (hue ${hue.toFixed(0)})`);
  }
  for (const file of ['src/professional.css', 'src/proposal.css', 'src/structured/structured.css']) for (const [, selector, body] of (await read(file)).matchAll(/([^{}]+)\{([^{}]*)\}/g)) if (selector.includes('.status')) assert.doesNotMatch(body, /amber/, selector.trim());
});

test('a rendered status keeps its word, its mark and a status colour in every family', async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    for (const family of professionalFamilies) {
      await page.setContent(await renderProfessionalHtml(document([
        { type: 'paragraph', html: everyStatus.join(' ') },
        { type: 'list-item', html: everyStatus.join(' ') },
        { type: 'callout', variant: 1, title: 'Note', html: everyStatus.join(' ') },
        { type: 'table', headers: ['Item', everyStatus[0]], rows: everyStatus.map(status => ['Example', status]) },
      ], family)));
      const seen = await page.evaluate(() => [...document.querySelectorAll('.status')].map(node => ({ state: node.className.replace('status status-', ''), word: node.textContent, mark: getComputedStyle(node, '::before').content, colours: [getComputedStyle(node).color, getComputedStyle(node, '::before').color], background: getComputedStyle(node).backgroundColor })));
      assert.equal(seen.length, 4 * Object.keys(statusMarks).length + 1, family);
      for (const status of seen) {
        assert.equal(status.word, `Word for ${status.state}`);
        assert.ok(status.mark.startsWith(`"${statusMarks[status.state]}"`), `${family} ${status.state} mark: ${status.mark}`);
        for (const colour of status.colours) assert.equal(colour, `rgb(${rgb(`status-${status.state}`).join(', ')})`, `${family} ${status.state}`);
        assert.equal(status.background, 'rgba(0, 0, 0, 0)');
      }
    }
  } finally { await browser.close(); }
  assert.throws(() => document([{ type: 'paragraph', html: statusSpan('warning', 'Late') }]), /Unsupported status: warning/);
  assert.throws(() => document([{ type: 'paragraph', html: statusSpan('checked', ' ') }]), /needs a word/);
  for (const empty of ['<b></b>', '<b> </b>', ' <b><i>\n</i></b> ']) assert.throws(() => validateStatusMarkup(statusSpan('checked', empty)), /needs a word/, empty);
  for (const worded of ['Checked', '<b>Checked</b>', ' <b> x</b>']) assert.doesNotThrow(() => validateStatusMarkup(statusSpan('checked', worded)), worded);
  for (const variant of [2, 3]) assert.throws(() => document([{ type: 'callout', variant, title: 'Panel', html: everyStatus[0] }]), /white surface/);
});

test('Word keeps the status word and mark as editable text in the status colour', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'rovn-status-'));
  try {
    const out = path.join(dir, 'status.docx');
    await renderOffice(document([{ type: 'paragraph', html: everyStatus.join(' ') }], 'memo'), { out, format: 'docx' });
    const xml = await (await JSZip.loadAsync(await fs.readFile(out))).file('word/document.xml').async('string');
    for (const [state, mark] of Object.entries(statusMarks)) {
      assert.ok(xml.includes(`${mark} </w:t>`), state); assert.ok(xml.includes(`Word for ${state}`));
      assert.ok(xml.includes(rgb(`status-${state}`).map(channel => channel.toString(16).padStart(2, '0')).join('').toUpperCase()));
    }
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
  const model = document([{ type: 'paragraph', text: 'Body' }], 'memo');
  model.sections[0].blocks[0].html = statusSpan('warning', 'Late');
  assert.throws(() => validateOfficeDocument(model), /Unsupported status/);
});

const glyphs = 'Rōvn 0123456789 $1,234.50 ✓ ✕ ○';
const faceSpecimen = [
  { type: 'lead', text: glyphs.slice(0, 25) },
  { type: 'paragraph', html: `${glyphs} office attribute staff <em>oblique Rōvn 0123456789</em> <strong><em>bold oblique Rōvn</em></strong> a -&gt; b` },
  { type: 'paragraph', html: '<code>sha256:9f86d081 Rōvn 2026-12-25T09:30:00Z a -&gt; b</code>' },
  { type: 'key-values', items: [{ label: 'Rōvn', value: '1,111' }, { label: 'Second', value: '8,888' }] },
  { type: 'table', headers: ['Item', 'Value'], columnTypes: ['text', 'number'], rows: [['One', '1111111'], ['Eight', '8888888']] },
];

test('each role draws Rōvn, digits and marks in its own embedded face with even tabular figures', async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage(); await page.setContent(await renderProfessionalHtml(document(faceSpecimen)));
    await page.evaluate(() => document.fonts.ready);
    const client = await page.context().newCDPSession(page); await client.send('DOM.enable'); await client.send('CSS.enable');
    const { root } = await client.send('DOM.getDocument');
    const faces = async selector => {
      const { nodeId } = await client.send('DOM.querySelector', { nodeId: root.nodeId, selector });
      return (await client.send('CSS.getPlatformFontsForNode', { nodeId })).fonts.map(font => ({ name: font.postScriptName, embedded: font.isCustomFont }));
    };
    for (const [selector, pattern] of [['.lead', /^CrimsonPro/], ['.section-body > p:not(.lead)', /^Allo/], ['.section-body em', /^Allo-Oblique$/], ['.section-body strong em', /^Allo-BoldOblique$/], ['.section-body code', /^FragmentMono/], ['.key-values dd', /^CrimsonPro/], ['td.number', /^Allo/]]) {
      const used = await faces(selector);
      assert.ok(used.length > 0 && used.every(font => font.embedded && pattern.test(font.name)), `${selector}: ${JSON.stringify(used)}`);
    }
    // Allo's contextual ligature would draw a typed "->" as an arrow; the glyph, not the extracted text, shows it.
    const arrows = await page.evaluate(() => { const probe = document.querySelector('.section-body > p:not(.lead)'); const width = text => { const context = document.createElement('span'); context.textContent = text; probe.append(context); const result = context.getBoundingClientRect().width; context.remove(); return result; }; return { typed: width('->'), apart: width('-') + width('>'), settings: [...document.body.querySelectorAll('*')].map(node => getComputedStyle(node).fontFeatureSettings) }; });
    assert.ok(Math.abs(arrows.typed - arrows.apart) < 1, `"->" is drawn as one glyph: ${JSON.stringify([arrows.typed, arrows.apart])}`);
    assert.ok(arrows.settings.every(value => value === '"clig" 0'));
    const widths = await page.evaluate(() => ['td.number', '.key-values dd'].map(selector => [...document.querySelectorAll(selector)].map(node => { const range = document.createRange(); range.selectNodeContents(node); return range.getBoundingClientRect().width; })));
    for (const [narrow, wide] of widths) assert.ok(Math.abs(narrow - wide) < .05, `tabular figures differ: ${narrow} and ${wide}`);
  } finally { await browser.close(); }
});

test('the PDF embeds only the three document faces, keeps typed text and reports any fallback', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'rovn-faces-'));
  try {
    const out = path.join(dir, 'faces.pdf'); const result = await renderProfessional(document(faceSpecimen), { out });
    assert.deepEqual(result.warnings, []);
    for (const face of [/^AlloVariable/, /^Allo-Oblique$/, /^Allo-BoldOblique$/, /^CrimsonPro/, /^FragmentMono/]) assert.ok(result.embeddedFonts.some(name => face.test(name)), `${face} in ${result.embeddedFonts}`);
    assert.ok(result.embeddedFonts.every(name => /^(Allo|CrimsonPro|FragmentMono)/.test(name)), String(result.embeddedFonts));
    const printed = (await run('pdftotext', [out, '-'])).stdout.replace(/\s+/g, ' ');
    for (const phrase of [glyphs, 'office attribute staff', 'bold oblique Rōvn', 'sha256:9f86d081 Rōvn 2026-12-25T09:30:00Z', 'a -> b']) assert.ok(printed.includes(phrase), phrase);
    // Page numbers are the only monospaced text here, so the face must load without body text asking for it.
    const plain = await renderProfessional(document([{ type: 'paragraph', text: 'No code and no date.' }]), { out: path.join(dir, 'plain.pdf') });
    assert.deepEqual(plain.warnings, []); assert.ok(plain.embeddedFonts.includes('FragmentMono-Regular'));
    const fallback = await renderProfessional(document([{ type: 'paragraph', text: 'Unsupported 漢字 characters.' }]), { out: path.join(dir, 'fallback.pdf') });
    assert.match(fallback.warnings.join('\n'), /missing from the document faces/);
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});

test('vendored Allo files match their recorded source hashes and keep the licence', async () => {
  for (const folder of ['allo', 'allo-static']) {
    const source = await read(`assets/fonts/${folder}/SOURCE.txt`);
    const recorded = [...source.matchAll(/^([0-9a-f]{64}) {2}(\S+)$/gm)];
    const files = (await fs.readdir(new URL(`../assets/fonts/${folder}/`, import.meta.url))).filter(file => file !== 'SOURCE.txt').sort();
    assert.deepEqual(recorded.map(match => match[2]).sort(), files, folder); assert.ok(files.length > 1);
    for (const [, hash, file] of recorded) assert.equal(createHash('sha256').update(await fs.readFile(new URL(`../assets/fonts/${folder}/${file}`, import.meta.url))).digest('hex'), hash, file);
    assert.match(await read(`assets/fonts/${folder}/OFL.txt`), /SIL Open Font License, Version 1\.1/);
  }
  assert.match(await read('assets/fonts/allo-static/SOURCE.txt'), /^Modified:/m);
});

test('our example copy has no dashes used as punctuation, banned words or misspelt brand; licensed text is untouched', async () => {
  const dir = new URL('../examples/professional/', import.meta.url);
  for (const file of (await fs.readdir(dir)).filter(name => /\.(?:md|json)$/.test(name) && name !== 'legal-reference.json')) {
    const copy = await fs.readFile(new URL(file, dir), 'utf8');
    assert.doesNotMatch(copy, /[\u2012-\u2015]/, file); assert.doesNotMatch(copy, /\b(?:free|forever)\b/i, file); assert.doesNotMatch(copy, /\bRovn\b|RōVN/, file);
  }
  const { metadata } = JSON.parse(await read('examples/professional/legal-reference.json'));
  assert.doesNotMatch(Object.values(metadata).join(' '), /[\u2012-\u2015]/);
  assert.equal(createHash('sha256').update(await read('examples/professional/sources/commonpaper-nda/Mutual-NDA.md')).digest('hex'), '51accb97035821280371ff3088871e3866927ef0ce60e64ed5244883f11b6cfe');
});
