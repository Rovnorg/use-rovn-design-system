/** Shared rules and markup for the structured families (hire-audit and
 * revalidation-brief): schema errors, dates, status words and the page frame. */
import fs from 'node:fs';
import Ajv2020 from 'ajv/dist/2020.js';
import { statusMarks } from '../status.mjs';
export { copyWarnings, sharedProblems, strings } from './text-rules.mjs';

const ajv = new Ajv2020({ allErrors: true, discriminator: true, strictTypes: false });
const compiled = new Map();
export function schemaProblems(kind, input) {
  if (!compiled.has(kind)) compiled.set(kind, ajv.compile(JSON.parse(fs.readFileSync(new URL(`../../schemas/${kind}.schema.json`, import.meta.url), 'utf8'))));
  const validate = compiled.get(kind);
  if (validate(input)) return [];
  const problems = validate.errors.filter(error => !['oneOf', 'if'].includes(error.keyword)).map(error => {
    const at = error.instancePath.slice(1).replaceAll('/', '.') || 'document';
    if (error.keyword === 'additionalProperties') return `${at}.${error.params.additionalProperty} is not allowed here.`;
    if (error.keyword === 'required') return `${at}.${error.params.missingProperty} is required.`;
    if (error.keyword === 'const' || error.keyword === 'enum') return `${at} must be ${[error.params.allowedValue ?? error.params.allowedValues].flat().map(value => JSON.stringify(value)).join(' or ')}.`;
    return `${at} ${error.message}.`;
  });
  return problems.length ? [...new Set(problems)] : ['The document does not match its schema.'];
}

/* Dates and times ------------------------------------------------------- */
const day = 86_400_000;
export function dayNumber(date) {
  const at = Date.parse(`${date}T00:00:00Z`);
  if (Number.isNaN(at) || new Date(at).toISOString().slice(0, 10) !== date) throw new Error(`${date} is not a calendar date.`);
  return at / day;
}
export function instant(text) {
  dayNumber(text.slice(0, 10));
  const at = Date.parse(text);
  if (Number.isNaN(at)) throw new Error(`${text} is not a time.`);
  return at;
}
const parts = (at, timeZone, options) => Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone, ...options }).formatToParts(at).map(part => [part.type, part.value]));
export function dateIn(at, timeZone) { const { year, month, day: date } = parts(at, timeZone, { year: 'numeric', month: '2-digit', day: '2-digit' }); return `${year}-${month}-${date}`; }
export function longDate(date) { const { year, month, day: number } = parts(dayNumber(date) * day, 'UTC', { year: 'numeric', month: 'long', day: 'numeric' }); return `${month} ${number}, ${year}`; }
export function shortDate(date) { const { year, month, day: number } = parts(dayNumber(date) * day, 'UTC', { year: 'numeric', month: 'short', day: 'numeric' }); return `${month} ${number}, ${year}`; }
export function monthName(month) { const { year, month: name } = parts(dayNumber(`${month}-01`) * day, 'UTC', { year: 'numeric', month: 'long' }); return `${name} ${year}`; }
export function clockTime(at, timeZone) {
  const { hour, minute, dayPeriod, timeZoneName } = parts(at, timeZone, { hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });
  return { time: `${hour}:${minute} ${dayPeriod}`, zone: timeZoneName };
}
/** A time as the document's reader sees it on their own clock, zone named. */
export function when(text, timeZone) { const at = instant(text); const { time, zone } = clockTime(at, timeZone); return { date: shortDate(dateIn(at, timeZone)), time: `${time} ${zone}` }; }
export function asOfParts({ at: text, timeZone }) {
  const at = instant(text); let offset;
  try { offset = parts(at, timeZone, { timeZoneName: 'longOffset' }).timeZoneName; } catch { throw new Error(`asOf.timeZone ${timeZone} is not an IANA time zone name.`); }
  const own = text.endsWith('Z') ? '+00:00' : text.slice(-6);
  if ((offset === 'GMT' ? 'GMT+00:00' : offset) !== `GMT${own}`) throw new Error(`asOf.at uses offset ${own}, but ${timeZone} was at ${offset} then.`);
  const { time, zone } = clockTime(at, timeZone); const date = dateIn(at, timeZone);
  return { at, date, long: longDate(date), time, zone, timeZone, offset: `UTC${own}`, line: `As of ${longDate(date)}, ${time} ${zone}` };
}

/* Rules both families share --------------------------------------------- */
export function npiCheckDigitPasses(npi) {
  const sum = [...`80840${npi}`].reverse().reduce((total, character, index) => { const digit = Number(character) * (index % 2 ? 2 : 1); return total + (digit > 9 ? digit - 9 : digit); }, 0);
  return sum % 10 === 0;
}
export function npiProblem(npi, synthetic, at) {
  if (synthetic && npiCheckDigitPasses(npi)) return `${at} passes the NPI check digit, so it could belong to a real person or facility. A synthetic document needs a number that fails it.`;
  if (!synthetic && !npiCheckDigitPasses(npi)) return `${at} fails the NPI check digit.`;
  return null;
}
export function duplicate(ids) { return ids.find((id, index) => ids.indexOf(id) !== index); }

/* Markup ---------------------------------------------------------------- */
export const esc = value => String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
/** A mark and a word. `rest` finishes the phrase in small type. */
export function status(state, word, rest = '') {
  if (!Object.hasOwn(statusMarks, state) || !String(word).trim()) throw new Error(`Unsupported status: ${state}.`);
  return `<span class="status status-${state}" data-mark="${esc(statusMarks[state])}">${esc(word)}${rest ? `<small> ${esc(rest)}</small>` : ''}</span>`;
}
export const time = ({ date, time: clock }) => `<span class="stamp">${esc(date)}, ${esc(clock)}</span>`;
export const link = (url, text = url) => `<a href="${esc(url)}">${esc(text)}</a>`;
export const cite = ({ text, url }) => `<a class="citation" href="${esc(url)}">${esc(text)}</a>`;
/** What kind of authority a citation is, in words, so guidance never passes for law. */
export const authority = { statute: 'Statute', regulation: 'Regulation', compact_rule: 'Compact rule', agency_guidance: 'Agency guidance', organization_policy: 'Organization policy', publication: 'Publication' };
export const citeTyped = citation => `${cite(citation)} <span class="authority">${authority[citation.type]}</span>`;
export const plural = (count, word, words = `${word}s`) => `${new Intl.NumberFormat('en-US').format(count)} ${count === 1 ? word : words}`;
/** A host name that may wrap after a dot, never inside a label. */
export const hostLink = url => `<a href="${esc(url)}">${esc(new URL(url).host.replace(/^www\./, '')).replaceAll('.', '.<wbr>')}</a>`;

/** columns: [{ head, sub?, width, class?, html: row => string }]. The head is repeated
 * by print on each page and beside each value on a narrow screen. `sub` names what
 * the small lines of a cell hold. A short table is kept on one page
 * unless `split` allows it to run on. */
export function table({ caption, columns, rows, group, className = '', split = rows.length > 8 }) {
  const total = columns.reduce((sum, column) => sum + column.width, 0);
  const cells = row => columns.map(column => `<td class="${column.class || ''}" data-label="${esc(column.head)}"><div>${column.html(row)}</div></td>`).join('');
  const groups = group ? [...new Set(rows.map(group))].map(name => [name, rows.filter(row => group(row) === name)]) : [[null, rows]];
  // The table and body roles keep table semantics when narrow screens stack the cells.
  return `<table class="data${split ? '' : ' whole-table'} ${className}" role="table">${caption ? `<caption>${esc(caption)}</caption>` : ''}<colgroup>${columns.map(column => `<col style="width:${(column.width / total * 100).toFixed(3)}%">`).join('')}</colgroup><thead role="rowgroup"><tr role="row">${columns.map(column => `<th scope="col" class="${(column.class || '').replace('mono', '')}">${esc(column.head)}${column.sub ? `<small>${esc(column.sub)}</small>` : ''}</th>`).join('')}</tr></thead>${groups.map(([name, members]) => `<tbody role="rowgroup">${name == null ? '' : `<tr class="group" role="row"><th scope="rowgroup" colspan="${columns.length}">${esc(name)}</th></tr>`}${members.map(row => `<tr role="row">${cells(row)}</tr>`).join('')}</tbody>`).join('')}</table>`;
}
/** A numbered part. Its heading states what the part found; the line above names
 * the subject. */
export function section(number, id, subject, finding, intro, body, className = '') {
  return `<section class="part ${className}" id="${id}" aria-labelledby="${id}-title"><header><span aria-hidden="true">${String(number).padStart(2, '0')}</span><h2 id="${id}-title"><small>${esc(subject)}</small> ${esc(finding)}</h2>${intro ? `<p>${intro}</p>` : ''}</header>${body}</section>`;
}
/** The time everything in the record refers to. */
export function asOfPanel(asOf) {
  return `<div class="as-of"><b>As of</b><strong>${esc(asOf.long)}</strong><span>${esc(asOf.time)} ${esc(asOf.zone)}</span><span>${esc(asOf.timeZone)}, ${esc(asOf.offset)}</span></div>`;
}
const cssString = text => `"${String(text).replace(/[\\"<\n\r]/g, character => `\\${character.codePointAt(0).toString(16)} `)}"`;
export const syntheticLabel = 'Synthetic sample';
const sampleLine = `${syntheticLabel}. No real person, facility or result`;
/** The line that names the record on every page after the first, in 58 characters.
 * A long document ID takes the place of the kind, then a long name is cut. The name
 * is printed in full on the first page. */
function runningTitle(document, { subject, kind }) {
  const letters = [...subject]; const left = 58 - document.documentId.length - 2; const beside = left - kind.length - 2;
  const [room, tail] = beside >= Math.min(letters.length, 14) ? [beside, `, ${kind}`] : [left, ''];
  return `${letters.length > room ? `${letters.slice(0, room - 1).join('').trimEnd()}…` : subject}${tail}, ${document.documentId}`;
}
/** Exactly the words each page prints in its margins: the sample label, the record,
 * the time and the page count. Screen readers of the HTML get the same facts in the
 * banner, because page margins do not exist there. */
export const frameText = (document, asOf, title, page, pages) => [...(document.synthetic ? [sampleLine] : []), page === 1 ? document.documentId : runningTitle(document, title), 'Rōvn', asOf.line, `Page ${page} of ${pages}`];
export function pageFrame(document, asOf, title) {
  const box = (name, text, font = '400 8pt/12pt var(--font-text)') => `@${name}{content:${text};font:${font};color:var(--secondary);vertical-align:middle;white-space:nowrap}`;
  return `@page{size:Letter;margin:.74in .65in .7in;${document.synthetic ? box('top-left', cssString(sampleLine), '600 8pt/12pt var(--font-text)') : ''}${box('top-right', cssString(runningTitle(document, title)))}${box('bottom-left', '"Rōvn"', '500 9pt/12pt var(--font-display)')}${box('bottom-center', cssString(asOf.line))}${box('bottom-right', '"Page " counter(page) " of " counter(pages)')}}@page:first{${box('top-right', cssString(document.documentId))}}`;
}
export function banner(document, asOf) {
  return `<div class="screen-frame">${document.synthetic ? `<strong>${syntheticLabel}</strong><span>No real person, facility or result</span>` : ''}<code>${esc(document.documentId)}</code><span>${esc(asOf.line)}</span></div>`;
}
