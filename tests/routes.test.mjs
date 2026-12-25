/** The commands the documentation prints, run as a reader would run them. */
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile); const root = new URL('..', import.meta.url).pathname; let dir;
before(async () => { dir = await fs.mkdtemp(path.join(os.tmpdir(), 'routes-')); }); after(() => fs.rm(dir, { recursive: true, force: true }));
const script = async (name, ...args) => { try { return { code: 0, ...await run(process.execPath, [path.join(root, 'scripts', name), ...args], { cwd: root, maxBuffer: 16 * 1024 * 1024 }) }; } catch (error) { return error; } };
const passes = async (...args) => { const result = await script(...args); assert.equal(result.code, 0, `${args.join(' ')}\n${result.stderr}`); return result.stdout; };
const sample = name => path.join(root, 'examples/professional', name); const start = async (file, length) => (await fs.readFile(file)).subarray(0, length).toString('latin1');

test('every JSON document in the examples still renders to PDF, and a prepared file renders again', async () => {
  for (const name of ['brand-editorial.json', 'legal-reference.json']) { const out = path.join(dir, `${name}.pdf`); assert.ok(JSON.parse(await passes('render.mjs', sample(name), '--out', out)).pages >= 1); assert.equal(await start(out, 5), '%PDF-'); }
  const prepared = path.join(dir, 'memo.json'); await passes('render.mjs', sample('executive-memo.md'), '--prepare', prepared); assert.equal(JSON.parse(await fs.readFile(prepared, 'utf8')).schemaVersion, 2);
  assert.equal(JSON.parse(await passes('render.mjs', prepared, '--out', path.join(dir, 'memo.pdf'))).family, 'memo');
});

test('Word, PowerPoint and Excel export from the command line, and a signed record or a brief does not', async () => {
  const prepared = path.join(dir, 'office.json'); await passes('render.mjs', sample('executive-memo.md'), '--prepare', prepared);
  for (const [input, format] of [[prepared, 'docx'], [sample('pilot-deck.json'), 'pptx'], [sample('pricing-workbook.json'), 'xlsx']]) { const out = path.join(dir, `out.${format}`); await passes('export-office.mjs', input, '--out', out); assert.equal(await start(out, 2), 'PK'); }
  for (const name of ['hire-audit-nurse', 'revalidation-brief']) { const out = path.join(dir, `${name}.docx`); const refused = await script('export-office.mjs', sample(`${name}.json`), '--out', out); assert.notEqual(refused.code, 0); assert.match(refused.stderr, /prints only to PDF/); await assert.rejects(fs.stat(out)); }
});

test('the gallery script builds every example without a failure', async () => {
  const out = path.join(dir, 'gallery'); await passes('build-professional-gallery.mjs', out);
  const record = JSON.parse(await fs.readFile(path.join(out, 'generation-record.json'), 'utf8')); assert.deepEqual(record.failures, []); assert.equal(record.examples.length, 12);
});

test('an uppercase .PDF name keeps the PDF and its companion files apart, on every PDF route', async () => {
  for (const [name, input, ...options] of [['RECORD', sample('hire-audit-nurse.json')], ['MEMO', sample('executive-memo.md')], ['REPORT', path.join(root, 'examples/sample.md'), '--layout', 'report-v1']]) {
    await passes('render.mjs', input, '--out', path.join(dir, `${name}.PDF`), ...options);
    assert.equal(await start(path.join(dir, `${name}.PDF`), 5), '%PDF-', name); assert.match(await start(path.join(dir, `${name}.html`), 15), /^<!doctype html>$/i, name); assert.ok(JSON.parse(await fs.readFile(path.join(dir, `${name}.qa.json`), 'utf8')).pageCount >= 1);
  }
});

test('the renderer prints no record whose file reads two ways', async () => {
  let files = 0;
  const twice = async (name, find, add) => { const text = await fs.readFile(sample(`${name}.json`), 'utf8'); assert.ok(text.includes(find)); const file = path.join(dir, `twice-${++files}.json`); await fs.writeFile(file, text.replace(find, `${add}\n${find}`)); return file; };
  const out = path.join(dir, 'twice.pdf');
  for (const [file, key] of [[await twice('hire-audit-nurse', '"decision": "deferred"', '"decision": "approved",'), 'decision'], [await twice('hire-audit-nurse', '"occ_health_cleared": false', '"occ_health_cleared": true,'), 'occ_health_cleared'], [await twice('revalidation-brief', '"headline":', '"headline": "Nothing is due",'), 'headline'], [await twice('revalidation-brief', '"headline":', '"\\u0068eadline": "Nothing is due",'), 'headline']]) {
    const refused = await script('render.mjs', file, '--out', out); assert.equal(refused.code, 1); assert.match(refused.stderr, new RegExp(`the key "${key}" twice`)); await assert.rejects(fs.stat(out));
  }
  // Another program may escape letters or spell a number differently. An unsigned brief is only data.
  const escaped = path.join(dir, 'escaped.json'); await fs.writeFile(escaped, (await fs.readFile(sample('revalidation-brief.json'), 'utf8')).replace('"Dana Placeholder"', '"\\u0044ana Placeholder"').replace('"value": 64,', '"value": 64.0,')); await passes('render.mjs', escaped, '--out', out);
  // A signed file is checked as text, so the same edits are refused there.
  const signed = path.join(dir, 'signed.json'); await fs.writeFile(signed, (await fs.readFile(sample('hire-audit-nurse.json'), 'utf8')).replace('"Nellie Fixture"', '"\\u004eellie Fixture"')); assert.equal((await script('render.mjs', signed, '--out', out)).code, 1);
});
