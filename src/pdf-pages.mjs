/** What a PDF actually shows: words with their positions, page by page. */
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const run = promisify(execFile);
const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decode = text => text.replace(/&(?:#(\d+)|#x([0-9a-f]+)|(\w+));/gi, (all, decimal, hex, name) => decimal ? String.fromCodePoint(Number(decimal)) : hex ? String.fromCodePoint(parseInt(hex, 16)) : entities[name] ?? all);

/** [{ width, height, words: [{ text, left, top, right, bottom }] }] in points. */
export async function pdfPages(file) {
  const { stdout } = await run('pdftotext', ['-bbox', file, '-'], { maxBuffer: 64 * 1024 * 1024 });
  return stdout.split('<page ').slice(1).map(page => {
    const [, width, height] = page.match(/^width="([\d.]+)" height="([\d.]+)"/);
    const words = [...page.matchAll(/<word xMin="([-\d.]+)" yMin="([-\d.]+)" xMax="([-\d.]+)" yMax="([-\d.]+)">([\s\S]*?)<\/word>/g)].map(([, left, top, right, bottom, text]) => ({ text: decode(text), left: Number(left), top: Number(top), right: Number(right), bottom: Number(bottom) }));
    return { width: Number(width), height: Number(height), words };
  });
}
export const pageText = page => page.words.map(word => word.text).join(' ');
/** Words that cross the margins, in points. */
export const outside = (page, margin) => page.words.filter(word => word.left < margin.left - .5 || word.right > page.width - margin.right + .5 || word.top < margin.top - .5 || word.bottom > page.height - margin.bottom + .5);
/** Pairs of words that print over each other. A word's box includes its ascent, so
 * neighbouring lines may touch by a little. */
export function overprinted(page) {
  const found = [];
  for (let a = 0; a < page.words.length; a++) for (let b = a + 1; b < page.words.length; b++) {
    const [one, two] = [page.words[a], page.words[b]]; if (Math.min(one.right, two.right) - Math.max(one.left, two.left) <= 1) continue;
    const down = Math.min(one.bottom, two.bottom) - Math.max(one.top, two.top);
    if (down >= .6 * Math.min(one.bottom - one.top, two.bottom - two.top)) found.push(`"${one.text}" prints over "${two.text}"`);
  }
  return found;
}
/** The words in the top and bottom margins, where only the page frame belongs. */
export const inMargins = (page, margin) => page.words.filter(({ top, bottom }) => (top + bottom) / 2 <= margin.top || (top + bottom) / 2 >= page.height - margin.bottom);
/** { name: page number } for every place inside the PDF that a link can reach. */
export async function pdfDestinations(file) {
  const { stdout } = await run('pdfinfo', ['-dests', file], { maxBuffer: 64 * 1024 * 1024 });
  return Object.fromEntries([...stdout.matchAll(/^\s*(\d+)\s+\[.*\]\s+"(.*)"\s*$/gm)].map(([, page, name]) => [name, Number(page)]));
}
