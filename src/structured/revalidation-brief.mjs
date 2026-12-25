/** Hospital Executive Reality and Revalidation Brief. One page with what needs a
 * decision, what is exposed and what is true, then the pages that support it.
 * Every number is measured, modeled, calculated from rows shown, or unknown. */
import { asOfPanel, asOfParts, authority, cite, clockTime, dateIn, dayNumber, duplicate, esc, instant, link, longDate, monthName, npiProblem, plural, section, sharedProblems, shortDate, status, table } from './common.mjs';
import { duration, monthNames, verdictWord } from './text-rules.mjs';

const basisWords = { measured: 'Measured', modeled: 'Modeled', unknown: 'Unknown', calculated: 'Calculated' };
const window = 90; // days ahead that count as near; the label always states it
const farthest = 20 * 366; // days from the as-of date beyond which a due date is a typing error
const submissions = { not_started: ['attention', 'Not started'], in_preparation: ['waiting', 'In preparation'], submitted: ['attested', 'Submitted'], approved: ['attested', 'Approved'] };
const clocks = { controllable: 'Controllable', external_hold: 'External hold, receipted' };
const noOwner = () => status('attention', 'No owner named');

const decimals = 2; const integer = new Intl.NumberFormat('en-US', { maximumFractionDigits: decimals });
export function show({ value, unit, atLeast }) {
  if (value == null) return 'Unknown';
  const text = /^usd/.test(unit) ? `${value < 0 ? '-' : ''}$${integer.format(Math.abs(value))}` : unit === 'percent' ? `${integer.format(value)}%` : unit === 'days' || unit === 'hours' ? `${integer.format(value)} ${value === 1 ? unit.slice(0, -1) : unit}` : integer.format(value);
  return atLeast ? `At least ${text}` : text;
}
/** A figure never breaks inside itself. A long one is set smaller instead. */
const whole = figure => { const text = show({ ...figure, atLeast: false }); return `${figure.atLeast ? 'At least ' : ''}<span class="whole${text.length > 11 ? ' long' : ''}">${esc(text)}</span>`; };

const isSent = row => ['submitted', 'approved'].includes(row.submission.status);
const isOpen = row => row.submission.status !== 'approved';
const isLate = (row, asOf) => row.due.status === 'dated' && row.due.date < asOf.date;
/** Every enrollment is in exactly one of these. */
function buckets(document) {
  const asOf = asOfParts(document.asOf); const open = document.enrollments.filter(isOpen); const by = (a, b) => a.due.date.localeCompare(b.due.date);
  const dated = open.filter(row => row.due.status === 'dated').sort(by);
  return {
    open, dated,
    past: dated.filter(row => isLate(row, asOf) && !isSent(row)), sentLate: dated.filter(row => isLate(row, asOf) && isSent(row)), ahead: dated.filter(row => !isLate(row, asOf)),
    tbd: open.filter(row => row.due.status === 'tbd'), blank: open.filter(row => row.due.status === 'blank'), approved: document.enrollments.filter(row => !isOpen(row)),
  };
}
const sum = rows => { const known = rows.filter(row => row.monthlyPayments.value != null); return { value: known.length || !rows.length ? known.reduce((total, row) => total + row.monthlyPayments.value, 0) : null, atLeast: known.length > 0 && known.length < rows.length, unit: 'usd_per_month' }; };
const clockDays = (clock, kind) => clock.segments.filter(segment => segment.clock === kind).reduce((total, { from, to }) => total + dayNumber(to) - dayNumber(from), 0);

/** Numbers this file adds up itself, so no author can type a total that the rows
 * below it do not support. */
export function calculated(document) {
  const asOf = asOfParts(document.asOf); const { open, dated, past, sentLate, ahead, tbd, blank } = buckets(document);
  const near = ahead.filter(row => dayNumber(row.due.date) - dayNumber(asOf.date) <= window); const undated = [...tbd, ...blank];
  const count = (label, value, from) => ({ label, value, unit: 'count', basis: { type: 'calculated', from } });
  const amount = (label, members, from) => ({ label, ...sum(members), basis: { type: 'calculated', from: `${from}${members.some(row => row.monthlyPayments.value == null) ? ' Rows with an unknown amount are left out, so this is a minimum.' : ''}` } });
  const days = (label, value, from) => ({ label, value, unit: 'days', basis: { type: 'calculated', from } });
  const soon = `rows due from the as-of date to ${window} days after it`;
  const result = {
    'count.listed': count('Enrollments listed', document.enrollments.length, 'Rows in the enrollment table.'),
    'count.dated': count('Open enrollments with a due date', dated.length, 'Rows with a due date that are not approved.'),
    'count.pastDue': count('Past due, nothing submitted', past.length, 'Rows with a due date before the as-of date and no submission.'),
    'count.submittedLate': count('Submitted, due date passed', sentLate.length, 'Rows with a due date before the as-of date that are submitted and not approved.'),
    'count.near': count(`Due within ${window} days`, near.length, `Open ${soon}.`),
    'count.tbd': count('Due date shown as TBD', tbd.length, 'Rows where the list shows TBD.'),
    'count.blank': count('Due date blank', blank.length, 'Rows where the list shows no date.'),
    'count.unowned': count('Open enrollments with no named owner', open.filter(row => row.owner == null).length, 'Open rows with no owner.'),
    'count.unknownAmount': count('Enrollments with an unknown amount', open.filter(row => row.monthlyPayments.value == null).length, 'Open rows whose monthly payments are unknown.'),
    'amount.pastDue': amount('Monthly payments, past due', past, 'Sum of monthly payments on past due rows.'),
    'amount.submittedLate': amount('Monthly payments, submitted, due date passed', sentLate, 'Sum of monthly payments on submitted rows whose due date has passed.'),
    'amount.near': amount(`Monthly payments, due within ${window} days`, near, `Sum of monthly payments on open ${soon}.`),
    'amount.nearNotSubmitted': amount(`Monthly payments, due within ${window} days, not submitted`, near.filter(row => !isSent(row)), `Sum over ${soon} with no submission.`),
    'amount.nearSubmitted': amount(`Monthly payments, due within ${window} days, submitted`, near.filter(isSent), `Sum over submitted ${soon}.`),
    'amount.dated': amount('Monthly payments, all dated', dated, 'Sum of monthly payments on open rows with a due date.'),
    'amount.undated': amount('Monthly payments, no date shown', undated, 'Sum of monthly payments on TBD and blank rows.'),
  };
  let own = 0; let held = 0;
  for (const clock of document.clocks) {
    const controllable = clockDays(clock, 'controllable'); const external = clockDays(clock, 'external_hold'); own += controllable; held += external;
    result[`clock.${clock.id}.controllable`] = days(`${clock.id}, controllable`, controllable, `Dates in the ${clock.id} rows.`);
    result[`clock.${clock.id}.hold`] = days(`${clock.id}, external hold`, external, `Dates in the ${clock.id} rows.`);
    result[`clock.${clock.id}.total`] = days(`${clock.id}, total`, clock.totalDays, `Dates in the ${clock.id} rows.`);
  }
  result['clock.controllable'] = days('Controllable, all items', own, 'Sum over section 05.');
  result['clock.hold'] = days('External hold, all items', held, 'Sum over section 05.');
  result['clock.total'] = days('Total, all items', own + held, 'Sum over section 05.');
  return result;
}

const allowedDigits = new RegExp([
  '\\{\\{[^{}]*\\}\\}', `\\b(?:${monthNames}) \\d{1,2}, \\d{4}\\b`, `\\b(?:${monthNames}) \\d{4}\\b`, '\\b\\d{4}-\\d{2}-\\d{2}\\b',
  '\\b\\d+ (?:CFR|U\\.S\\.C\\.|USC) (?:part )?[\\dA-Za-z.-]+(?:\\([A-Za-z\\d]+\\))*', '\\bCMS-\\d+[A-Z]*\\b', '\\b[CDE]\\d{1,3}\\b',
].join('|'), 'g');
/** Digits typed into prose have no basis. Dates, legal citations, form names and the
 * IDs of rows that exist are not quantities. Without `ids`, any row ID passes. */
export const bareNumber = (text, ids) => text.replace(allowedDigits, match => /^[CDE]\d+$/.test(match) && ids && !ids.has(match) ? match : '').match(/\S*\p{N}\S*/u)?.[0];

/** Sentences an executive reads as findings. */
const prose = document => [
  ['headline', document.headline],
  ...Object.entries(document.figures).map(([name, { label }]) => [`figures.${name}.label`, label]),
  ...['truths', 'exposures'].flatMap(name => document[name].map((item, index) => [`${name}.${index}.text`, item.text])),
  ...document.decisions.flatMap(item => ['decision', 'why', 'recommendation', 'ifNotDecided'].map(key => [`decisions ${item.id} ${key}`, item[key]])),
  ...document.unknowns.flatMap((item, index) => [[`unknowns.${index}.item`, item.item], [`unknowns.${index}.why`, item.why], [`unknowns.${index}.next.action`, item.next.action]]),
  ...document.clocks.flatMap(clock => [[`clocks ${clock.id} item`, clock.item], ...clock.segments.map((segment, index) => [`clocks ${clock.id} segments.${index}.label`, segment.label])]),
];
/** Names keep their own digits (Route 9 Clinic), but not an amount or a percentage. */
const nameFields = ({ organization, reader, preparedBy, decisions, enrollments }) => [
  ['organization.name', organization.name], ['reader.name', reader.name], ['reader.title', reader.title], ['preparedBy.name', preparedBy.name], ['preparedBy.title', preparedBy.title],
  ...decisions.flatMap(({ id, owner }) => [[`decisions ${id} owner.name`, owner.name], [`decisions ${id} owner.title`, owner.title]]),
  ...enrollments.flatMap(({ id, name, kind, owner }) => [[`enrollments ${id} name`, name], [`enrollments ${id} kind`, kind], [`enrollments ${id} owner`, owner ?? '']]),
];

export function problems(document) {
  const found = sharedProblems(document); const say = text => found.push(text); const asOf = asOfParts(document.asOf); const today = dayNumber(asOf.date);
  const real = (date, at) => { if (date != null) try { return dayNumber(date); } catch (error) { say(`${at}: ${error.message}`); } return null; };
  const basis = ({ value, unit, basis: { type, asOf: measuredOn } }, at) => {
    if (/^usd/.test(unit) && value != null && (!Number.isInteger(value) || Math.abs(value) > 99_999_999_999)) say(`${at} must be whole dollars, below one hundred billion.`);
    if (['count', 'days'].includes(unit) && value != null && (!Number.isSafeInteger(value) || value < 0)) say(`${at} must be a whole number that is not negative.`);
    if (['hours', 'percent'].includes(unit) && value != null && (value < 0 || value > 99_999_999_999 || Number(value.toFixed(decimals)) !== value)) say(`${at} must not be negative or have more than ${decimals} decimals, because the page would print another number.`);
    if ((type === 'unknown') !== (value == null)) say(value == null ? `${at} has no value, so its basis must be unknown.` : `${at} has a value but its basis is unknown. Give the source or the assumption, or remove the number.`);
    real(measuredOn, `${at} basis.asOf`); if (measuredOn > asOf.date) say(`${at} was measured after the as-of date.`);
  };
  for (const [name, figure] of Object.entries(document.figures)) basis(figure, `figures.${name}`);
  for (const [name, list] of [['enrollments', document.enrollments], ['decisions', document.decisions], ['clocks', document.clocks]]) { const repeated = duplicate(list.map(item => item.id)); if (repeated) say(`${name}: ${repeated} is used twice.`); }
  for (const row of document.enrollments) {
    basis({ ...row.monthlyPayments, unit: 'usd_per_month' }, `enrollments ${row.id} monthlyPayments`); if (row.monthlyPayments.value < 0 || row.monthlyPayments.value > 999_999_999) say(`enrollments ${row.id} monthlyPayments must be from zero to below one billion.`);
    const due = real(row.due.date, `enrollments ${row.id} due`); if (due != null && Math.abs(due - today) > farthest) say(`enrollments ${row.id} is due on ${row.due.date}, more than 20 years from the as-of date. Check the date.`);
    real(row.submission.on, `enrollments ${row.id} submission`); if (row.submission.on > asOf.date) say(`enrollments ${row.id} was submitted after the as-of date.`);
    const npi = npiProblem(row.npi, document.synthetic, `enrollments ${row.id} npi`); if (npi) say(npi);
  }
  real(document.dueDateSource.edition, 'dueDateSource.edition');
  if (instant(document.dueDateSource.readAt) > asOf.at) say('dueDateSource was read after the as-of time.');
  for (const decision of document.decisions) if ((real(decision.by, `decisions ${decision.id}`) ?? Infinity) < today) say(`decisions ${decision.id} is due before the as-of date.`);
  for (const unknown of document.unknowns) real(unknown.next.due, 'unknowns next.due');

  const before = found.length;
  for (const clock of document.clocks) {
    const at = `clocks ${clock.id}`; real(clock.startedOn, at); real(clock.readOn, at);
    if (clock.readOn > asOf.date) say(`${at} was read after the as-of date.`);
    let cursor = clock.startedOn;
    for (const segment of clock.segments) {
      const from = real(segment.from, at); const to = real(segment.to, at); real(segment.receipt?.on, at);
      if (segment.from !== cursor) say(`${at}: "${segment.label}" starts on ${segment.from}, but the time before it ends on ${cursor}. Every day belongs to exactly one clock.`);
      if (to <= from) say(`${at}: "${segment.label}" must end after it starts.`);
      if (segment.receipt && (segment.receipt.on > asOf.date || segment.receipt.on < segment.from)) say(`${at}: the receipt for "${segment.label}" must date from the hold.`);
      cursor = segment.to;
    }
    if (cursor !== clock.readOn) say(`${at} is read on ${clock.readOn}, but its last segment ends on ${cursor}.`);
    if (found.length === before) {
      const [own, held] = ['controllable', 'external_hold'].map(kind => clockDays(clock, kind));
      if (own + held !== clock.totalDays) say(`${at}: ${own} controllable plus ${held} external days is ${own + held}, not the stated total of ${clock.totalDays}.`);
    }
  }
  if (found.length === before) {
    const known = { ...document.figures, ...calculated(document) }; const ids = new Set([...document.enrollments, ...document.decisions, ...document.clocks].map(item => item.id));
    for (const [at, text] of prose(document)) {
      const number = bareNumber(text, ids); if (number) say(`${at} has the number "${number}" with no basis. Add it to figures and write {{its name}} in the text.`);
      const spelled = text.replace(/\{\{[^{}]*\}\}(?: an? \w+)?/g, '').match(duration)?.[0]; // "{{hours}} a week" is a rate, not a duration
      if (spelled && !number) say(`${at} has the duration "${spelled}" with no basis. Add it to figures and write {{its name}} in the text.`);
      for (const [, name] of text.matchAll(/\{\{([^{}]*)\}\}/g)) if (!Object.hasOwn(known, name)) say(`${at} refers to {{${name}}}, which is not a figure.`);
      const cleared = text.match(/\b(?:exempt\w*|(?:non[- ]?)?complian\w+|(?:not|no longer|nothing) due|in good standing)\b/i)?.[0]; if (cleared) say(`${at} says "${cleared}". A due date list, a TBD or a blank does not establish that.`);
      const verdict = verdictWord(text); if (verdict) say(`${at} says "${verdict}". This brief states facts and decisions, not a score.`);
    }
    for (const [at, text] of nameFields(document)) { const amount = text.match(/\p{Sc}\s*\p{N}\S*|\S*\p{N}\s*%/u)?.[0]; if (amount) say(`${at} has the number "${amount}" with no basis.`); }
    for (const name of ['truths', 'exposures']) for (const item of document[name]) if (!Object.hasOwn(known, item.figure)) say(`${name} refers to the figure ${item.figure}, which does not exist.`);
    for (const { id, atStake } of document.decisions) if (atStake != null && !Object.hasOwn(known, atStake)) say(`decisions ${id} atStake refers to the figure ${atStake}, which does not exist.`);
  }
  return found;
}

export function render(document) {
  const asOf = asOfParts(document.asOf); const { enrollments, organization, reader, preparedBy, dueDateSource, decisions } = document;
  const known = { ...document.figures, ...calculated(document) }; const { open, past, sentLate, ahead, tbd, blank, approved } = buckets(document);
  // Basis references follow the order in which a reader meets the figures. They
  // are letters, because a raised digit beside a number reads as an exponent, and
  // i, l and o are left out because they read as digits.
  const alphabet = 'abcdefghjkmnpqrstuvwxyz'; const order = [];
  const letters = index => (index >= alphabet.length ? letters(Math.floor(index / alphabet.length) - 1) : '') + alphabet[index % alphabet.length];
  const reference = name => { if (!order.includes(name)) order.push(name); const letter = letters(order.indexOf(name)); return `<sup><a href="#basis-${letter}" aria-label="Basis ${letter}">${letter}</a></sup>`; };
  // "At least" opens a sentence with a capital and sits inside one without it.
  const inline = (name, before) => { const words = show(known[name]); return /(?:^|[.!?]\s*)$/.test(before) ? words : words.replace(/^At least/, 'at least').replace(/^Unknown$/, 'unknown'); };
  const fill = text => esc(text).replace(/\{\{([^{}]*)\}\}/g, (_, name, at, all) => `<b class="number">${esc(inline(name, all.slice(0, at)))}</b>${reference(name)}`);
  const plain = text => text.replace(/\{\{([^{}]*)\}\}/g, (_, name, at, all) => inline(name, all.slice(0, at)));
  const due = date => `<span class="date">${esc(shortDate(date))}</span>`; const owner = name => name ? esc(name) : noOwner();
  const aMonth = figure => figure.unit === 'usd_per_month' && figure.value != null ? '<span class="unit">a month</span>' : '';
  const statement = ({ figure: name, text }) => { const figure = known[name]; const late = name === 'count.pastDue' && figure.value > 0; return `<article><p class="figure${figure.value == null ? ' none' : ''}">${figure.atLeast ? '<span class="unit">At least</span>' : ''}${whole({ ...figure, atLeast: false })}${reference(name)}${late ? status('blocked', 'Past due') : aMonth(figure)}</p><div><p>${fill(text)}</p><small>${esc(figure.label)}. ${basisWords[figure.basis.type]}.</small></div></article>`; };
  const headline = fill(document.headline);
  const brief = table({ className: 'wanted', rows: decisions, columns: [
    { head: 'Decision', sub: 'Recommended', width: 48, html: row => `<span class="fact"><i><a href="#${row.id}">${row.id}</a></i><span><b>${fill(row.decision)}</b>${fill(row.recommendation)}</span></span>` },
    { head: 'At stake', width: 19, class: 'number', html: row => row.atStake ? `<b>${whole(known[row.atStake])}</b>${reference(row.atStake)}${aMonth(known[row.atStake])}` : 'Not measured' },
    { head: 'Owner', width: 20, html: row => `${esc(row.owner.name)}<small>${esc(row.owner.title)}</small>` },
    { head: 'Decide by', width: 13, html: row => `<b>${due(row.by)}</b><small data-page-of="${row.id}"></small>` },
  ] });
  const exposures = document.exposures.map(statement).join(''); const truths = document.truths.map(statement).join('');

  // Exposure by month ----------------------------------------------------
  const rows = []; const add = (name, members, group, flag) => { if (members.length) rows.push({ name, rows: members, group, flag }); };
  add('Past due', past, 'Due date shown', true); add('Submitted, date passed', sentLate, 'Due date shown');
  const month = row => { const [year, number] = row.due.date.split('-').map(Number); return year * 12 + number - 1; };
  const text = index => `${Math.floor(index / 12)}-${String(index % 12 + 1).padStart(2, '0')}`; const used = [...new Set(ahead.map(month))];
  for (const [index, at] of used.entries()) {
    rows.push({ name: monthName(text(at)), rows: ahead.filter(row => month(row) === at), group: 'Due date shown' });
    const following = used[index + 1]; // a run of months with nothing due is one row, not a page of zeros
    if (following > at + 1) rows.push({ name: following === at + 2 ? monthName(text(at + 1)) : `${monthName(text(at + 1))} to ${monthName(text(following - 1))}`, rows: [], group: 'Due date shown' });
  }
  add('TBD', tbd, 'No due date shown'); add('Blank', blank, 'No due date shown');
  const of = (members, type) => members.filter(row => row.monthlyPayments.basis.type === type).reduce((total, row) => total + row.monthlyPayments.value, 0);
  const total = of(open, 'measured') + of(open, 'modeled'); const share = value => total ? value / total * 100 : 0;
  const bar = members => { const parts = ['measured', 'modeled'].map(type => [type, of(members, type)]).filter(([, value]) => value > 0); if (!parts.length) return ''; const percent = share(parts.reduce((all, [, value]) => all + value, 0)); return `<span class="share">${percent < 1 ? 'Under 1' : Math.round(percent)}%</span><span class="bar" aria-hidden="true">${parts.map(([type, value]) => `<i class="${type}" style="width:${share(value).toFixed(2)}%"></i>`).join('')}</span>`; };
  const basisText = members => ['measured', 'modeled', 'unknown'].map(type => [type, members.filter(row => row.monthlyPayments.basis.type === type).length]).filter(([, count]) => count).map(([type, count]) => `${count} ${type}`).join(', ') || 'None due';
  const exposure = table({ className: 'exposure', rows, group: row => row.group, columns: [
    { head: 'Due', width: 20, html: row => row.flag ? status('blocked', row.name) : `<b>${esc(row.name)}</b>` },
    { head: 'Enrollments', width: 13, class: 'number', html: row => String(row.rows.length) },
    { head: 'Monthly payments', width: 18, class: 'number', html: row => row.rows.length ? whole(sum(row.rows)) : '$0' },
    { head: 'Share of the known total', width: 27, class: 'plot', html: row => bar(row.rows) },
    { head: 'Basis of the amounts', width: 23, html: row => basisText(row.rows) },
  ] });
  const caveat = '<aside class="caveat"><h3>A blank or TBD date does not establish exemption or compliance.</h3><p>It means only that this edition of the list shows no date. TBD means CMS has not set one yet. A blank is unexplained, so treat it as unknown and ask the Medicare contractor.</p></aside>';
  const read = clockTime(instant(dueDateSource.readAt), asOf.timeZone);
  const source = `Due dates: ${link(dueDateSource.url, dueDateSource.name)}, edition of ${esc(longDate(dueDateSource.edition))}, read ${esc(longDate(dateIn(instant(dueDateSource.readAt), asOf.timeZone)))} at ${esc(read.time)} ${esc(read.zone)}.`;

  const kinds = [['Past due', past], ['Submitted, due date passed', sentLate], ['Due date ahead', ahead], ['TBD', tbd], ['Blank', blank], ['Approved', approved]].filter(([, members]) => members.length);
  const subtotal = new Map(kinds.flatMap(([name, members]) => members.map(row => [row, `${name}: ${plural(members.length, 'enrollment')}, ${show(sum(members)).replace(/^At/, 'at').replace(/^Unknown$/, 'amount unknown')}${sum(members).value == null ? '' : ' a month'}`])));
  const roster = table({ className: 'roster', rows: kinds.flatMap(([, members]) => members), group: row => subtotal.get(row), columns: [
    { head: 'Enrollment', width: 33, html: row => `<span class="fact" id="${row.id}"><i>${row.id}</i><span><b>${esc(row.name)}</b>${esc(row.kind).replace(/\bCMS-\w+/g, '<span class="whole">$&</span>')}<small class="mono">NPI ${esc(row.npi)}</small></span></span>` },
    { head: 'Due date', width: 13, html: row => row.due.status === 'tbd' ? status('waiting', 'TBD') : row.due.status === 'blank' ? status('attention', 'Blank') : `${due(row.due.date)}${past.includes(row) ? status('blocked', 'Past due') : ''}` },
    { head: 'Submission', width: 16, html: row => `${status(...submissions[row.submission.status])}${row.submission.on ? `<small>${esc(shortDate(row.submission.on))}</small><small class="mono">${esc(row.submission.receiptId)}</small>` : ''}` },
    { head: 'Monthly payments', sub: 'Basis', width: 24, class: 'paid', html: ({ monthlyPayments: { value, basis } }) => `<b>${whole({ value, unit: 'usd_per_month' })}</b><small>${basisWords[basis.type]}. ${esc(basis.source ?? basis.assumption ?? basis.reason)}${basis.asOf ? `, <span class="whole">${esc(shortDate(basis.asOf))}</span>` : ''}</small>` },
    { head: 'Owner', width: 14, html: row => owner(row.owner) },
  ] });

  // Two-Clock view -------------------------------------------------------
  const longest = Math.max(...document.clocks.map(clock => clock.totalDays)); const days = value => plural(value, 'day');
  const track = clock => { const own = clockDays(clock, 'controllable'); const held = clockDays(clock, 'external_hold'); return `<div class="clock"><p><b>${clock.id} ${esc(clock.item)}</b><span>${days(own)} controllable + ${days(held)} external hold = <b>${days(clock.totalDays)}</b></span></p><div class="track" aria-hidden="true" style="width:${(clock.totalDays / longest * 100).toFixed(2)}%">${clock.segments.map(segment => { const length = dayNumber(segment.to) - dayNumber(segment.from); return `<i class="${segment.clock}" style="flex-grow:${length}">${length / longest > .06 ? `<b>${length}</b>` : ''}</i>`; }).join('')}</div></div>`; };
  const legend = '<p class="legend"><span><i class="controllable"></i>Controllable: this organization can act</span><span><i class="external_hold"></i>External hold: waiting on an outside party, with a receipt</span></p>';
  const segments = document.clocks.flatMap(clock => clock.segments.map(segment => ({ ...segment, of: clock })));
  const clockTable = table({ split: true, className: 'segments', rows: segments, group: row => `${row.of.id} ${row.of.item}, dates read from ${row.of.source}`, columns: [
    { head: 'Step', width: 28, html: row => esc(row.label) },
    { head: 'Clock', width: 17, html: row => `<b>${clocks[row.clock]}</b>` },
    { head: 'From', width: 14.5, html: row => due(row.from) },
    { head: 'To', width: 14.5, html: row => due(row.to) },
    { head: 'Days', width: 8.5, class: 'number', html: row => String(dayNumber(row.to) - dayNumber(row.from)) },
    { head: 'Owner or receipt', width: 24, html: row => row.receipt ? `${esc(row.party)}<small>${esc(row.receipt.what)}, ${esc(shortDate(row.receipt.on))}</small><small class="mono">${esc(row.receipt.id)}</small>` : owner(row.owner) },
  ] });

  const wanted = decisions.map(row => `<article class="decision" id="${row.id}"><div class="who"><i>${row.id}</i><b>${esc(row.owner.name)}</b><span>${esc(row.owner.title)}</span><span>By ${due(row.by)}</span></div><div><h3>${fill(row.decision)}</h3><dl><div><dt>Why now</dt><dd>${fill(row.why)}</dd></div><div><dt>Recommended</dt><dd>${fill(row.recommendation)}</dd></div><div><dt>If not decided</dt><dd>${fill(row.ifNotDecided)}</dd></div></dl></div></article>`).join('');
  const unknowns = document.unknowns.length ? table({ rows: document.unknowns, columns: [
    { head: 'Not known', width: 28, html: row => `<b>${fill(row.item)}</b>` }, { head: 'Why', width: 31, html: row => fill(row.why) },
    { head: 'Next step', sub: 'Owner', width: 28, html: row => `${fill(row.next.action)}<small>${esc(row.next.owner)}</small>` }, { head: 'Due', width: 13, html: row => row.next.due ? due(row.next.due) : 'No date set' },
  ] }) : '<p>The preparer recorded nothing as unknown. That is the preparer’s statement, not a check made by this document.</p>';
  const rules = table({ rows: document.rules, columns: [{ head: 'What it says', width: 58, html: row => esc(row.rule) }, { head: 'Kind', width: 15, html: row => `<b>${authority[row.citation.type]}</b>` }, { head: 'Citation', width: 27, html: row => cite(row.citation) }] });

  for (const name of Object.keys(document.figures)) reference(name); // a supplied figure is listed even when no sentence uses it
  const explain = ({ basis }) => basis.type === 'measured' ? `${esc(basis.source)}, <span class="whole">${esc(shortDate(basis.asOf))}</span>` : esc(basis.assumption ?? basis.reason ?? basis.from);
  const register = table({ className: 'register', rows: order.map((name, index) => ({ letter: letters(index), ...known[name] })), columns: [
    { head: 'Ref', width: 6, html: row => `<span class="mono" id="basis-${row.letter}">${row.letter}</span>` },
    { head: 'Figure', width: 33, html: row => esc(row.label) },
    { head: 'Value', width: 18, class: 'number', html: whole },
    { head: 'Basis', width: 12, html: row => `<b>${basisWords[row.basis.type]}</b>` },
    { head: 'Source, assumption or reason', width: 31, html: explain },
  ] });
  const first = decisions.map(row => row.by).sort()[0]; const { 'clock.controllable': own, 'clock.total': all, 'count.near': near, 'count.unowned': unowned } = known;
  const tally = ['measured', 'modeled', 'calculated', 'unknown'].map(type => [type, order.filter(name => known[name].basis.type === type).length]).filter(([, count]) => count).map(([type, count]) => `${count} ${type}`).join(', ');

  const body = `<header class="masthead"><div><!--lockup--><p class="kind">Reality and revalidation brief</p><p class="subject">${esc(organization.name)}, ${esc(organization.location)}</p><p class="reader">For ${esc(reader.name)}, ${esc(reader.title)}<br>Prepared by ${esc(preparedBy.name)}, ${esc(preparedBy.title)}</p></div>${asOfPanel(asOf)}<h1>${headline}</h1></header>
<section class="lead-panel" aria-labelledby="wanted-title"><header class="ink"><h2 id="wanted-title">What needs a decision</h2><p>${plural(decisions.length, 'decision')}, the first by ${esc(longDate(first))}</p></header>${brief}</section>
<section class="band"><h2>What is exposed</h2><div class="statements">${exposures}<p class="note">Payments that could stop while an enrollment is held or deactivated. Not a forecast of loss.</p></div></section>
<section class="band"><h2>What is true</h2><div class="statements">${truths}</div></section>
${section(1, 'decisions', 'Decisions wanted', `${plural(decisions.length, 'decision')}, the first by ${longDate(first)}`, '', wanted, 'fresh')}
${section(2, 'unknown', 'Not known', document.unknowns.length ? `${plural(document.unknowns.length, 'question has', 'questions have')} no answer` : 'Nothing was recorded as unknown', '', unknowns)}
${section(3, 'exposure', 'Exposure by month', `${past.length} past due, ${near.value} due within ${window} days`, source, `${exposure}<p class="legend"><span><i class="measured"></i>Measured amounts</span><span><i class="modeled"></i>Modeled amounts</span><span>Unknown amounts are counted but not drawn. Approved enrollments are left out.</span></p>${caveat}`)}
${section(4, 'enrollments', 'Exposure by enrollment', unowned.value ? `${plural(unowned.value, 'open enrollment has', 'open enrollments have')} no named owner` : 'Every open enrollment has a named owner', '', roster)}
${section(5, 'clocks', 'Two-Clock view', `${own.value} of ${plural(all.value, 'day')} were ours to use`, 'Every day belongs to one clock. A day counts as an external hold only with a receipt from the outside party. Without one it counts as controllable. Totals add the days of each application, so days that overlap are counted more than once.', `<div class="clocks">${legend}${document.clocks.map(track).join('')}<p class="total">All items: ${esc(show(own))} controllable + ${esc(show(known['clock.hold']))} external hold = <b>${esc(show(all))}</b></p></div>${clockTable}`)}
${section(6, 'rules', 'Rules and guidance relied on', 'Guidance explains a rule. It is not the rule', '', rules)}
${section(7, 'basis', 'Basis for each number', `${plural(order.length, 'number')}: ${tally}`, 'Measured numbers name a source and a date. Modeled numbers name the assumption. Calculated numbers are added up from rows in this brief. Amounts for each enrollment carry their basis in section 04.', register)}
${document.synthetic ? `<aside class="about"><h2>About this sample</h2><p>${esc(document.aboutThisSample)}</p></aside>` : ''}`;
  return { title: `Reality and revalidation brief: ${plain(document.headline)}`, running: { subject: organization.name, kind: 'revalidation brief' }, body };
}
export const files = ['src/structured/revalidation-brief.mjs', 'schemas/revalidation-brief.schema.json'];
