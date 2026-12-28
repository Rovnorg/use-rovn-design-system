#!/usr/bin/env node
/** Rebuild the synthetic sample PDFs in samples/ from the records in
 * examples/professional. Pass another folder to leave samples/ alone. A sample
 * whose pages would not change is left as it is, because a PDF carries its own
 * creation time and would otherwise differ on every run. */
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { pdfPages } from '../src/pdf-pages.mjs';
import { root } from '../src/runtime.mjs';
import { renderStructured } from '../src/structured/index.mjs';

const run = promisify(execFile);
export const samples = ['hire-audit-physician', 'hire-audit-nurse', 'revalidation-brief'];
/** What a reader would see in a PDF, as text to compare: every word with its
 * place, the font table, every link, and the pixels of every page. */
export async function appearance(pdf) {
  const pages = await pdfPages(pdf); const maxBuffer = 512 * 1024 * 1024; const digest = data => createHash('sha256').update(data).digest('hex');
  const [fonts, links] = await Promise.all([run('pdffonts', [pdf]), run('pdfinfo', ['-url', pdf], { maxBuffer })]); const pixels = [];
  for (let page = 1; page <= pages.length; page++) pixels.push(digest((await run('pdftoppm', ['-r', '110', '-f', String(page), '-l', String(page), pdf], { encoding: 'buffer', maxBuffer })).stdout));
  return { words: pages.map(({ words }) => words), fonts: fonts.stdout.replace(/ +\d+ +\d+$/gm, ''), links: links.stdout, pixels };
}
export async function buildSamples(dir) {
  const work = await fs.mkdtemp(path.join(os.tmpdir(), 'samples-')); const built = [];
  try {
    await fs.mkdir(dir, { recursive: true });
    for (const name of samples) {
      const document = JSON.parse(await fs.readFile(path.join(root, 'examples/professional', `${name}.json`), 'utf8'));
      if (document.synthetic !== true) throw new Error(`${name} is not marked synthetic, so it cannot be a sample.`);
      const [fresh, kept] = [work, dir].map(folder => path.join(folder, `${name}.pdf`));
      const { pageCount, warnings } = await renderStructured(document, { out: fresh });
      if (warnings.length) throw new Error(`${name}: ${warnings.join(' ')}`);
      const before = await appearance(kept).catch(() => null); const changed = !before || JSON.stringify(before) !== JSON.stringify(await appearance(fresh));
      if (changed) await fs.copyFile(fresh, kept);
      built.push({ sample: `${name}.pdf`, pages: pageCount, changed });
    }
  } finally { await fs.rm(work, { recursive: true, force: true }); }
  return built;
}
if (import.meta.main ?? process.argv[1] === import.meta.filename) console.log(JSON.stringify(await buildSamples(path.resolve(process.argv[2] ?? path.join(root, 'samples'))), null, 2));
