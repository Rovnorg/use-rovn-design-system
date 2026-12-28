/** Dated Primary-Source Hire Audit: one clinician, one site, one role, one time.
 * The label printed for a fact comes from its evidence class, and what holds an
 * answer up comes from the facts and steps themselves, never from text. */
import { verifyReceipt } from '../receipt.mjs';
import { qrSvg } from '../qr.mjs';
import { asOfPanel, asOfParts, cite, citeTyped, dayNumber, duplicate, esc, hostLink, instant, link, longDate, npiProblem, plural, section, sharedProblems, shortDate, status, strings, table, time, when } from './common.mjs';
import { namesBrand, unsupportedForecast, verdictWord } from './text-rules.mjs';

export const evidenceLabels = {
  source_checked: ['checked', 'Checked at the source'],
  organization_verified: ['attested', 'Verified by the organization'],
  self_reported: ['reported', 'Self-reported'],
  pending: ['waiting', 'Pending'],
  expired: ['blocked', 'Expired'],
  conflicting: ['conflict', 'Conflicting'],
};
const confirmed = ['source_checked', 'organization_verified'];
const methods = {
  issuer_lookup: 'Issuer lookup page',
  issuer_data_service: 'Issuer data service',
  issuer_reply: 'Reply from the issuer',
  organization_review: 'Organization review',
  clinician_document: 'Clinician’s document',
  clinician_statement: 'Clinician’s statement',
  not_checked: 'Not checked yet',
};
const issuerMethods = ['issuer_lookup', 'issuer_data_service', 'issuer_reply'];
const allowedMethods = { source_checked: issuerMethods, organization_verified: ['organization_review'], self_reported: ['clinician_document', 'clinician_statement'] };
const questions = {
  start: ['Start', 'Begin employment and orientation'],
  practice: ['Practice', 'Treat patients at this site in this role'],
  bill: ['Bill', 'Bill the payers in scope'],
};
// Green is kept for evidence read at its source. An answer describes the record.
const answerWords = { yes: ['attested', 'Yes'], not_yet: ['waiting', 'Not yet'], no: ['blocked', 'No'], unknown: ['attention', 'Unknown'], not_applicable: ['not-applicable', 'Not applicable'] };
const decisions = { approved: ['attested', 'Approved'], approved_with_conditions: ['attention', 'Approved with conditions'], deferred: ['waiting', 'Deferred'], declined: ['blocked', 'Declined'] };
const events = {
  conditionalOffer: ['Conditional offer', null],
  disclosure: ['Written disclosure', '15 U.S.C. 1681b(b)(2)(A)'],
  authorization: ['Written authorization', '15 U.S.C. 1681b(b)(2)(A)'],
  reportOrdered: ['Report ordered', '15 U.S.C. 1681b(b)(2)(A)'],
  preAdverseNotice: ['Pre-adverse action notice', '15 U.S.C. 1681b(b)(3)(A)'],
  disputeWindow: ['Dispute window', null],
};
const fcraUrl = 'https://uscode.house.gov/us/usc/t15/s1681b/';
const health = 'occ_health_cleared';
const compactNames = { nlc: ['NLC', 'Nurse Licensure Compact'], imlc: ['IMLC', 'Interstate Medical Licensure Compact'] };

/** Steps recorded in an order the law or the notice itself does not allow. */
function orderFindings(background) {
  const at = name => background[name].status === 'recorded' ? instant(background[name].at ?? background[name].opensAt) : null;
  const after = (one, two) => at(one) != null && at(two) != null && at(one) > at(two);
  const late = [];
  for (const name of ['disclosure', 'authorization']) if (after(name, 'reportOrdered')) late.push({ name, text: `${events[name][0]} is recorded after the report was ordered.` });
  if (after('disclosure', 'authorization')) late.push({ name: 'authorization', text: 'Written authorization is recorded before the disclosure it depends on.' });
  if (after('preAdverseNotice', 'disputeWindow')) late.push({ name: 'disputeWindow', text: 'The dispute window opens before the pre-adverse action notice.' });
  if (background.disputeWindow.status === 'recorded' && instant(background.disputeWindow.closesAt) <= instant(background.disputeWindow.opensAt)) late.push({ name: 'disputeWindow', text: 'The dispute window closes before it opens.' });
  return late;
}
/* What to do about a step out of order. Paperwork does not cure it, so the advice is
 * about the report or the notice and never about correcting the record. */
const holdReport = 'Do not order or use a report until counsel or Human Resources decides whether a new authorization and a new report are needed.';
const orderAdvice = {
  disclosure: holdReport,
  authorization: holdReport,
  disputeWindow: 'Take no adverse action until counsel or Human Resources decides whether a new notice and window are needed.',
};
const missingSteps = background => Object.keys(events).filter(name => background[name].status === 'missing');
const windowOpen = ({ disputeWindow }, asOf) => disputeWindow.status === 'recorded' && instant(disputeWindow.closesAt) > asOf.at;

/** What stands in the way of each answer: { start, practice, bill } of fact IDs, step
 * names and occ_health_cleared. The printed "Holds up" column is this and nothing else. */
export function holdUps(document) {
  const { facts, background, occupationalHealth } = document; const asOf = asOfParts(document.asOf);
  const unsettled = name => facts.filter(fact => fact.gates.includes(name) && fact.outcome !== 'clear').map(fact => fact.id);
  const steps = [...missingSteps(background), ...orderFindings(background).map(({ name }) => name), ...(windowOpen(background, asOf) ? ['disputeWindow'] : [])];
  return { start: [...unsettled('start'), ...new Set(steps), ...(occupationalHealth.occ_health_cleared ? [] : [health])], practice: unsettled('practice'), bill: unsettled('bill') };
}

/* Only a person approves. The lists are a backstop for the attestation, not proof. */
const software = /\b(?:llms?|language models?|(?:chat)?gpt[\w.-]*|copilot|gemini|bots?|(?:chat|robo|review|hiring|hire|approval)bots?|algorithm\w*|software|automat\w*|autopilot|auto[- ]?(?:approv|sign|review|hire)\w*|workflow|claude (?:ai|code|opus|sonnet|haiku|\d\S*))\b/i;
const toolTitle = /\b(?:credentialing|approval|hiring|decision|scoring|review|screening|expert|computer|machine|virtual|digital)\b.{0,12}\b(?:agent|assistant|engine|model|system|tool)\b|^(?:the )?(?:agent|engine|machine|model|system|tool)$/i;
const notAName = /\b(?:agent|assistant|engine|machine|model|system|virtual|committee|office|department|team|staff|tbd|tba|unknown|unsigned|pending|none|nobody)\b|(?:^|\s)n\/?a(?:\s|$)/i;
const isSoftware = text => /\bAI\b|\bA\.I\./.test(text) || software.test(text) || namesBrand(text);
const sameName = (a, b) => a.normalize('NFKC').toLowerCase().replace(/[^\p{L}]+/gu, ' ').trim() === b.normalize('NFKC').toLowerCase().replace(/[^\p{L}]+/gu, ' ').trim();
function approverProblems({ approver, clinician }, asOf, moment) {
  const found = []; const { name, title, statement, authority } = approver;
  if (isSoftware(name.replace(/\bAi\b/, '')) || notAName.test(name) || isSoftware(title) || toolTitle.test(title) || isSoftware(statement) || isSoftware(authority) || /\bby (?:the |an? )?(?:agent|assistant|engine|machine|model|system)\b/i.test(statement)) found.push('approver must be a named person. Software never approves a hire, and neither does a committee or an office.');
  if (name.split(/\s+/).filter(word => /\p{L}/u.test(word)).length < 2) found.push('approver.name must be a person’s full name.');
  if (sameName(name, clinician.name)) found.push('approver is the clinician. Nobody approves their own hire.');
  const decided = moment(approver.decidedAt, 'approver.decidedAt');
  if (decided != null && decided < asOf.at) found.push('approver.decidedAt is earlier than the as-of time, so the decision was not made on this record.');
  return found;
}

export function problems(document) {
  const found = sharedProblems(document); const say = text => found.push(text);
  const asOf = asOfParts(document.asOf); const { facts, answers, background, approver, compacts, checkLimit } = document;
  const real = (date, at) => { if (date != null) try { return dayNumber(date); } catch (error) { say(`${at}: ${error.message}`); } return null; };
  const moment = (text, at) => { if (text != null) try { return instant(text); } catch (error) { say(`${at}: ${error.message}`); } return null; };
  const npi = npiProblem(document.clinician.npi, document.synthetic, 'clinician.npi'); if (npi) say(npi);
  real(document.role.proposedStart, 'role.proposedStart');
  const repeated = duplicate(facts.map(fact => fact.id)); if (repeated) say(`facts: ${repeated} is used twice.`);
  const named = new Map(facts.map(fact => [fact.id, fact]));

  for (const fact of facts) {
    const at = `facts ${fact.id}`; const checked = moment(fact.checkedAt, `${at} checkedAt`); const until = real(fact.validUntil, `${at} validUntil`); real(fact.sourceDataAsOf, `${at} sourceDataAsOf`); real(fact.next?.due, `${at} next.due`);
    if (checked != null && checked > asOf.at) say(`${at} was checked after the as-of time.`);
    if (fact.sourceDataAsOf && fact.sourceDataAsOf > asOf.date) say(`${at} has source data dated after the as-of date.`);
    const allowed = allowedMethods[fact.evidence];
    if (allowed && !allowed.includes(fact.method)) say(`${at} is ${fact.evidence}, which needs one of these methods: ${allowed.join(', ')}.`);
    if (confirmed.includes(fact.evidence) && (checked == null || !fact.receiptId)) say(`${at} is ${fact.evidence}, which needs checkedAt and receiptId.`);
    if (confirmed.includes(fact.evidence) && namesBrand(fact.source.name)) say(`${at} names Rōvn as its source. Name the source or the organization that checked it.`);
    if (fact.method === 'not_checked' && (checked != null || fact.receiptId)) say(`${at} says it was not checked but carries a time or a receipt.`);
    const past = until != null && fact.validUntil < asOf.date;
    if (past && fact.evidence !== 'expired') say(`${at} was valid only until ${fact.validUntil}, so its evidence must be expired.`);
    if (fact.evidence === 'expired' && !past) say(`${at} is expired but its validUntil date has not passed.`);
    if (fact.outcome === 'clear' && !confirmed.includes(fact.evidence)) say(`${at} is ${fact.evidence}, so its outcome cannot be clear.`);
    if (['pending', 'expired', 'conflicting'].includes(fact.evidence) && !fact.next) say(`${at} is ${fact.evidence} and needs a next step with an owner.`);
    else if (fact.outcome !== 'clear' && fact.gates.length && !fact.next) say(`${at} holds up ${fact.gates.join(' and ')} and needs a next step with an owner.`);
  }

  const missing = missingSteps(background); const outOfOrder = orderFindings(background); const holds = holdUps(document);
  for (const [name, answer] of Object.entries(answers)) {
    const at = `answers.${name}`; const { waitingOn, restsOn } = answer;
    for (const id of restsOn) if (!named.has(id)) say(`${at}.restsOn names ${id}, which is not a fact here.`); else if (!named.get(id).gates.includes(name)) say(`${at}.restsOn names ${id}, whose gates do not include ${name}.`);
    for (const id of waitingOn) {
      if (!Object.hasOwn(events, id) && !named.has(id) && id !== health) say(`${at}.waitingOn names ${id}, which is not a fact or step here.`);
      else if (!holds[name].includes(id) && !(name === 'start' && id === 'disputeWindow' && background.preAdverseNotice.status === 'recorded')) say(`${at}.waitingOn names ${id}, which does not hold it up.`);
    }
    if (answer.answer === 'yes') {
      const weak = restsOn.filter(id => named.has(id) && !confirmed.includes(named.get(id).evidence)); const stuck = holds[name].filter(id => named.has(id) && !weak.includes(id));
      const old = facts.filter(fact => fact.gates.includes(name) && fact.checkedAt && asOf.at - instant(fact.checkedAt) > checkLimit.days * 86_400_000).map(fact => fact.id);
      if (!restsOn.length) say(`${at} is yes but rests on no fact.`);
      if (weak.length) say(`${at} is yes but rests on ${weak.join(', ')}, which nobody has confirmed.`);
      if (stuck.length) say(`${at} is yes but ${stuck.join(', ')} still ${stuck.length === 1 ? 'holds' : 'hold'} it up.`);
      if (waitingOn.length) say(`${at} is yes but still waits on ${waitingOn.join(', ')}.`);
      if (old.length) say(`${at} is yes but ${old.join(', ')} ${old.length === 1 ? 'was' : 'were'} last checked more than ${plural(checkLimit.days, 'day')} before the as-of time.`);
      if (name === 'start' && !document.occupationalHealth.occ_health_cleared) say(`${at} cannot be yes while occupational health is pending.`);
      if (name === 'start' && (missing.length || outOfOrder.length)) say(`${at} cannot be yes while a background check step is missing or out of order.`);
      if (name === 'start' && windowOpen(background, asOf)) say(`${at} cannot be yes while the dispute window is open.`);
    } else if (answer.answer === 'not_applicable') {
      if (name !== 'bill') say(`${at} cannot be not_applicable.`);
      const gated = facts.filter(fact => fact.gates.includes(name)).map(fact => fact.id); if (gated.length) say(`${at} is not_applicable, but ${gated.join(', ')} names it in gates.`);
    } else {
      if (!waitingOn.length) say(`${at} is ${answer.answer} and must name what it waits on.`);
      const unnamed = holds[name].filter(id => !waitingOn.includes(id)); if (unnamed.length) say(`${at}.waitingOn must also name ${unnamed.join(', ')}.`);
    }
  }

  for (const [name, compact] of Object.entries(compacts)) if (compact.status === 'applies') {
    const { deadline } = compact;
    compact.steps.forEach((step, index) => {
      const at = `compacts.${name}.steps.${index}`; real(step.due, `${at}.due`); real(step.eta?.sourceDate, `${at}.eta.sourceDate`);
      const fact = named.get(step.fact);
      if (step.fact != null && !fact) say(`${at}.fact names ${step.fact}, which is not a fact here.`);
      else if (fact && (fact.next?.owner !== step.owner || fact.next?.due !== step.due)) say(`${at} settles ${step.fact}, so its owner and due date must match the next step of ${step.fact}.`);
    });
    if (deadline) {
      if (!named.has(deadline.fromFact)) say(`compacts.${name}.deadline.fromFact names ${deadline.fromFact}, which is not a fact here.`);
      const from = real(deadline.from, `compacts.${name}.deadline.from`); const by = real(deadline.by, `compacts.${name}.deadline.by`); if (from != null && by != null && by - from !== deadline.days) say(`compacts.${name}.deadline: ${deadline.from} plus ${deadline.days} days is not ${deadline.by}.`);
    }
  }
  for (const name of Object.keys(events)) {
    const event = background[name];
    for (const key of ['at', 'opensAt']) if ((moment(event[key], `background.${name}.${key}`) ?? 0) > asOf.at) say(`background.${name} is recorded after the as-of time.`);
    moment(event.closesAt, `background.${name}.closesAt`); real(event.next?.due, `background.${name}.next.due`);
  }
  const is = (name, state) => background[name].status === state;
  if (is('reportOrdered', 'recorded')) for (const name of ['disclosure', 'authorization']) if (is(name, 'not_applicable')) say(`background.${name} cannot be not_applicable, because the report was ordered.`);
  if (is('preAdverseNotice', 'recorded') && is('disputeWindow', 'not_applicable')) say('background.disputeWindow cannot be not_applicable, because a pre-adverse action notice is recorded.');
  if (!is('preAdverseNotice', 'recorded') && is('disputeWindow', 'recorded')) say('background.disputeWindow is recorded without a pre-adverse action notice.');
  if (document.occupationalHealth.occ_health_cleared && !is('conditionalOffer', 'recorded')) say('occ_health_cleared is true, which needs a recorded conditional offer.');

  if (approver) found.push(...approverProblems(document, asOf, moment));
  if (document.synthetic !== (document.receiptLink.status === 'synthetic')) say('receiptLink.status is "synthetic" in a synthetic document and in no other.');
  if (['service_answered', 'rerun_seen'].includes(document.receiptLink.status) !== (document.receiptLink.checkedAt != null)) say('receiptLink.checkedAt is the time the service was seen to answer, and is null unless it was.');
  moment(document.receiptLink.checkedAt, 'receiptLink.checkedAt');

  // An estimate belongs in eta, with its basis. A verdict belongs in the three answers.
  for (const [at, text] of strings(document)) {
    if (/\.url$|\.eta\.|^receipt\.|^background\.jurisdiction|citations?\.|^checkLimit|disputeWindow\.basis|^aboutThisSample/.test(at)) continue;
    const promise = unsupportedForecast(text, asOf.date); if (promise) say(`${at} forecasts a time with no basis: "${promise}" Put an estimate in eta with its source, or remove it.`);
    const verdict = /(?:^|\.)(?:name|title|due)$/.test(at) ? null : verdictWord(text); if (verdict) say(`${at} says "${verdict}". The three answers are not added together, and there is no score.`);
  }
  return found;
}

/** The address printed under the QR code and encoded in it. */
export const receiptAddress = receipt => `https://verify.rovn.to/v1/public/receipts/${receipt.bundleSha256}`;
/** The command a reader runs. FILE.json and PUBLIC-KEY.json stand for their files. */
export const checkCommand = receipt => `node scripts/verify-receipt.mjs FILE.json${receipt.keyId.startsWith('SYNTHETIC-TEST-KEY') ? '' : ' --key PUBLIC-KEY.json'}`;

/** Everything still to do, once: unsettled facts, background steps, occupational
 * health and compact steps that no fact already carries. */
function openItems(document, holds) {
  const { facts, background, compacts } = document; const states = { pending: ['waiting', 'Pending'], expired: ['blocked', 'Expired'], conflicting: ['conflict', 'Conflicting'], self_reported: ['reported', 'Unconfirmed'] };
  const late = orderFindings(background); const asOf = asOfParts(document.asOf);
  const rows = [
    ...facts.filter(fact => fact.next).map(fact => ({ id: fact.id, code: fact.id, item: fact.fact, why: fact.finding, state: fact.outcome === 'adverse' ? ['blocked', 'Adverse'] : states[fact.evidence] ?? ['waiting', 'Follow up'], ...fact.next })),
    ...missingSteps(background).map(name => ({ id: name, item: events[name][0], why: 'No time is recorded.', state: ['attention', 'Missing'], ...background[name].next })),
    ...late.map(({ name, text }) => ({ id: name, item: events[name][0], why: text, state: ['blocked', 'Out of order'], action: orderAdvice[name], owner: null, due: null })),
    ...(windowOpen(background, asOf) ? [{ id: 'disputeWindow', item: 'Dispute window', why: '', state: ['waiting', 'Open'], action: 'Take no adverse action before the window closes.', owner: null, due: background.disputeWindow.closesAt.slice(0, 10) }] : []),
    ...(document.occupationalHealth.occ_health_cleared ? [] : [{ id: health, item: 'Occupational health clearance', why: '', state: ['waiting', 'Pending'], action: 'Wait for the occupational health office to report clearance. Ask for no detail.', owner: 'Occupational health office', due: null }]),
    ...Object.entries(compacts).flatMap(([name, compact]) => compact.status === 'applies' ? compact.steps.filter(step => step.fact == null).map(step => ({ id: null, item: `${compactNames[name][1]} step`, why: '', state: ['waiting', 'To do'], action: step.step, owner: step.owner, due: step.due })) : []),
  ];
  return rows.map(row => ({ ...row, holds: Object.keys(questions).filter(name => row.id && holds[name].includes(row.id)).map(name => questions[name][0]) }))
    .sort((a, b) => (b.holds.length > 0) - (a.holds.length > 0) || (a.due ?? '9999').localeCompare(b.due ?? '9999'));
}

export function render(document, { trustedKeys }) {
  const receipt = verifyReceipt(document, trustedKeys); const signedAt = instant(receipt.signedAt);
  if (document.approver && instant(document.approver.decidedAt) > signedAt) throw new Error('The receipt was signed before the approver decided. Sign the document again after the decision.');
  if (signedAt < instant(document.asOf.at)) throw new Error('The receipt was signed before the as-of time.');
  if (document.receiptLink.checkedAt && instant(document.receiptLink.checkedAt) > signedAt) throw new Error('receiptLink.checkedAt is later than the signature. A receipt cannot vouch for something seen after it was signed.');
  const asOf = asOfParts(document.asOf); const { facts, answers, background, approver, compacts, clinician, site, role } = document;
  const holds = holdUps(document); const label = fact => status(...evidenceLabels[fact.evidence]); const factOf = id => facts.find(fact => fact.id === id);
  const due = date => date ? `<span class="date">${esc(shortDate(date))}</span>` : 'No date set';
  const owner = name => name ? esc(name) : '<b>No owner named</b>';
  const approvedNow = ['approved', 'approved_with_conditions'].includes(approver?.decision);

  const answer = name => {
    const { answer: value, statement, restsOn } = answers[name]; const [state, word] = answerWords[value]; const shown = restsOn.length > 6 ? restsOn.slice(0, 5) : restsOn;
    return `<article class="answer"><h2>${questions[name][0]}</h2><p class="meaning">${questions[name][1]}</p><p class="verdict">${value === 'yes' && !approvedNow ? status(state, 'Yes,', 'on the record') : status(state, word)}</p><p class="statement">${esc(statement)}</p><div class="rests">${value === 'yes' ? `<b>Rests on</b> ${shown.map(id => `<a href="#${id}">${esc(factOf(id).fact)}</a>`).join('; ')}${shown.length < restsOn.length ? `; ${restsOn.length - shown.length} more, marked in section 02` : ''}.` : ''}</div></article>`;
  };
  const decision = approver
    ? `<div>${status(...decisions[approver.decision])}</div><div class="ink"><p class="statement">${esc(approver.statement)}</p><p>${esc(approver.name)}, ${esc(approver.title)}. ${esc(Object.values(when(approver.decidedAt, asOf.timeZone)).join(', '))}.</p></div>`
    : `<div>${status('attention', 'Unsigned')}</div><div class="ink"><p class="statement">No person has approved this hire.</p><p>The answers below describe the record. They are not a decision.</p></div>`;
  const counts = Object.entries(evidenceLabels).map(([evidence, words]) => [facts.filter(fact => fact.evidence === evidence).length, words]).filter(([count]) => count).map(([count, words]) => `<li><b>${count}</b> ${status(...words)}</li>`).join('');

  const open = openItems(document, holds);
  const openTable = open.length ? table({
    caption: `${plural(open.length, 'open item')}, what holds up an answer first, then by due date`, rows: open, split: true, columns: [
      { head: 'Item', width: 37, html: row => `<span class="fact"><i>${row.code ? `<a href="#${row.code}">${row.code}</a>` : ''}</i><span><b>${esc(row.item)}</b>${row.why ? `<small>${esc(row.why)}</small>` : ''}</span></span>` },
      { head: 'State', width: 14.5, html: row => status(...row.state) },
      { head: 'Holds up', width: 10, html: row => row.holds.length ? `<b>${row.holds.join(', ')}</b>` : 'None' },
      { head: 'Next step', sub: 'Owner', width: 26, html: row => `${esc(row.action)}<small>${owner(row.owner)}</small>` },
      { head: 'Due', width: 12.5, html: row => due(row.due) },
    ] }) : '<p>No open items were recorded.</p>';

  const settled = facts.filter(fact => confirmed.includes(fact.evidence)).length;
  const record = table({ split: true,
    className: 'record', rows: facts, group: fact => fact.group, columns: [
      { head: 'Fact', sub: 'Finding', width: 34, html: fact => `<span class="fact" id="${fact.id}"><i>${fact.id}</i><span><b>${esc(fact.fact)}</b>${esc(fact.finding)}${fact.outcome === 'adverse' ? status('blocked', 'Adverse finding') : ''}<small>${fact.gates.length ? `Needed for ${fact.gates.map(name => questions[name][0]).join(', ')}` : 'Needed for none of the three answers'}</small></span></span>` },
      { head: 'Source', sub: 'Method', width: 23.5, html: fact => `${esc(fact.source.name)}<small>${methods[fact.method]}</small>${fact.source.url ? `<small>${hostLink(fact.source.url)}</small>` : ''}${fact.sourceDataAsOf ? `<small>Source data of ${esc(shortDate(fact.sourceDataAsOf))}</small>` : ''}` },
      { head: 'Evidence', sub: 'Time checked, Receipt ID', width: 29.5, html: fact => `${label(fact)}<small class="mono">${fact.checkedAt ? time(when(fact.checkedAt, asOf.timeZone)) : 'Not checked'}</small><small class="mono">${fact.receiptId ? esc(fact.receiptId) : 'No receipt'}</small>` },
      { head: 'Valid until', width: 13, html: fact => fact.validUntil ? due(fact.validUntil) : '<span class="none">Not stated</span>' },
    ] });

  const compact = ([name, value]) => {
    const [short, title] = compactNames[name];
    if (value.status === 'not_applicable') return `<p class="compact-none"><b>${title} (${short})</b> ${status('not-applicable', 'Not applicable')} ${esc(value.reason)}</p>`;
    const { deadline } = value; const from = deadline && factOf(deadline.fromFact);
    return `<div class="compact"><h3>${title} (${short})</h3><p>${esc(value.finding)} ${value.citations.map(citeTyped).join('; ')}</p>${deadline ? `<p class="deadline"><b>${esc(deadline.label)} ${esc(longDate(deadline.by))}.</b> That is ${deadline.days} days after ${esc(longDate(deadline.from))}. ${citeTyped(deadline.citation)} The date it counts from is <a class="ref" href="#${from.id}">${from.id}</a>: ${label(from)}</p>` : ''}${table({ rows: value.steps, columns: [
      { head: 'Next step', sub: 'Owner', width: 34, html: step => `${esc(step.step)}<small>${esc(step.owner)}</small>` },
      { head: 'Due', width: 13, html: step => due(step.due) },
      { head: 'Citation', sub: 'Kind', width: 24, html: step => citeTyped(step.citation) },
      { head: 'Estimate', sub: 'Its basis', width: 29, html: ({ eta }) => eta ? `<b>${esc(eta.estimate)}</b><small>${esc(eta.basis)} ${cite(eta.source)}, ${esc(shortDate(eta.sourceDate))}</small>` : '<b>No estimate given</b><small>No basis was supplied.</small>' },
    ] })}</div>`;
  };
  const applying = Object.entries(compacts).filter(([, value]) => value.status === 'applies');
  const compactFinding = applying.length === 2 ? 'Both compacts apply' : applying.length ? `The ${compactNames[applying[0][0]][1]} applies` : 'Neither compact applies';

  const late = orderFindings(background); const missing = missingSteps(background);
  const steps = Object.entries(events).map(([name, [title, rule]]) => {
    const step = background[name]; const wrong = late.filter(item => item.name === name).map(item => item.text);
    const at = step.status === 'missing' ? status('attention', 'Missing') : step.status === 'not_applicable' ? status('not-applicable', 'Not applicable') : step.opensAt ? `Opens ${time(when(step.opensAt, asOf.timeZone))}<br>Closes ${time(when(step.closesAt, asOf.timeZone))}` : time(when(step.at, asOf.timeZone));
    const basis = step.status === 'missing' ? `${esc(step.next.action)} ${owner(step.next.owner)}. ${step.next.due ? `Due ${esc(shortDate(step.next.due))}.` : 'No date set.'}` : step.status === 'not_applicable' ? esc(step.reason) : step.basis ? `${esc(step.basis)} ${citeTyped(step.citation)}` : step.note ? esc(step.note) : 'Time supplied by the organization.';
    return `<li class="${step.status}"><div class="at">${at}</div><div><b>${title}</b>${rule ? ` ${link(fcraUrl, rule)}` : ''}<p>${wrong.length ? `<b>Out of order.</b> ${wrong.map(esc).join(' ')} ` : ''}${basis}</p></div></li>`;
  }).join('');
  const ordered = ['disclosure', 'authorization', 'reportOrdered'].every(name => background[name].status === 'recorded');
  const backgroundFinding = late.length ? 'A step is recorded out of order' : missing.length ? `${plural(missing.length, 'step has', 'steps have')} no recorded time` : ordered ? 'Disclosure and authorization came before the report' : 'No report was ordered';
  const { jurisdiction } = background;

  const unknowns = document.unknowns.length ? table({ rows: document.unknowns, columns: [
    { head: 'Not known', width: 27, html: row => `<b>${esc(row.item)}</b>` },
    { head: 'Why', width: 31, html: row => esc(row.why) },
    { head: 'Next step', sub: 'Owner', width: 29, html: row => `${esc(row.next.action)}<small>${esc(row.next.owner)}</small>` },
    { head: 'Due', width: 13, html: row => due(row.next.due) },
  ] }) : '<p>The preparer recorded nothing more as unknown. That is the preparer’s statement, not a check made by this document.</p>';

  const approval = approver ? `<div class="approval signed"><p class="verdict">${status(...decisions[approver.decision])}</p><p>${esc(approver.statement)} The approver states that they read this record themselves.</p><dl class="facts"><div><dt>Name</dt><dd>${esc(approver.name)}</dd></div><div><dt>Title</dt><dd>${esc(approver.title)}</dd></div><div class="wide"><dt>Decided</dt><dd class="mono">${time(when(approver.decidedAt, asOf.timeZone))}</dd></div><div class="full"><dt>Authority at this site</dt><dd>${esc(approver.authority)}</dd></div></dl></div>`
    : `<div class="approval unsigned"><p class="verdict">${status('attention', 'Unsigned')}</p><p>No person has approved this hire. By signing, the approver states that they read this record themselves.</p><div class="lines">${['Name', 'Title', 'Authority at this site', 'Decision', 'Signature', 'Date and time'].map(line => `<div><span></span><b>${line}</b></div>`).join('')}</div></div>`;

  const address = receiptAddress(receipt); const signed = when(receipt.signedAt, asOf.timeZone); const seen = document.receiptLink.checkedAt ? Object.values(when(document.receiptLink.checkedAt, asOf.timeZone)).join(', ') : ''; const host = new URL(address).host;
  const [heading, liveness] = {
    synthetic: ['Receipt address', 'Synthetic sample: this address holds no live record and will not run a check.'],
    not_confirmed: ['Receipt address', 'This address was not confirmed to be live when this document was made.'],
    service_answered: ['Receipt address', `The receipt service answered at ${host} on ${seen}, before this receipt was signed. That does not show that it holds this receipt or can repeat a check.`],
    rerun_seen: ['One click re-run for the medical staff office', `The service at ${host} was seen to repeat the checks of an earlier receipt on ${seen}. This receipt was not signed yet.`],
  }[document.receiptLink.status];
  const testKey = receipt.keyId.startsWith('SYNTHETIC-TEST-KEY');
  const seal = `<div class="rerun"><a href="${esc(address)}">${qrSvg(address, `QR code for ${address}`)}</a><div><h3>${heading}</h3><p><b>${esc(liveness)}</b></p><p>The address identifies this receipt. To repeat a check by hand, open the source named beside each fact in section 02.</p><p class="address">${link(address)}</p></div></div>
  <div class="check"><h3>How to check the file</h3><ol><li>Ask the preparer for the signed data file whose document ID is ${esc(document.documentId)}.${testKey ? '' : ' Get the public key from its owner, not from this page.'}</li><li>In the public document system repository, run <code>${esc(checkCommand(receipt))}</code> with ${testKey ? 'that file' : 'those two files'}. It fails if a name or a value in the file has changed.</li><li>Compare the payload hash it prints with the one below, then compare this page with the file.</li></ol><p>The signature covers the data file, not this page. It shows that the file is unchanged since the key holder signed it. It does not show that a fact is true.${testKey ? ' This sample is signed with a public test key that anyone can rebuild, so its signature vouches for nothing.' : ''}</p></div>
  <div class="hashes"><h3>For the person checking the file</h3><dl class="facts"><div class="full"><dt>Payload SHA-256, canonical JSON (RFC 8785)</dt><dd class="mono">${receipt.payloadSha256}</dd></div><div class="full"><dt>Receipt SHA-256</dt><dd class="mono">${receipt.bundleSha256}</dd></div><div class="full"><dt>Ed25519 signature</dt><dd class="mono">${esc(document.receipt.signature)}</dd></div><div class="wide"><dt>Public key ID</dt><dd class="mono">${esc(receipt.keyId)}</dd></div><div class="wide"><dt>Signed</dt><dd class="mono">${esc(`${signed.date}, ${signed.time}`)}</dd></div></dl></div>`;

  const { days, basis } = document.checkLimit;
  const body = `<header class="masthead"><div><!--lockup--><p class="kind">Primary-source hire audit</p><h1>${esc(clinician.name)}<span>, ${esc(clinician.credential)}</span></h1><p class="subject">${esc(role.title)}, ${esc(site.name)}</p></div>${asOfPanel(asOf)}</header>
<p class="scope-line">${esc(document.scope.statement)}</p>
<section class="decision-band" aria-labelledby="human-decision"><h2 id="human-decision">Human approval</h2><div class="split">${decision}</div></section>
<section class="answers" aria-label="Three separate answers">${Object.keys(questions).map(answer).join('')}</section>
<p class="separate">These are three separate answers. They are not added together, and a yes to one does not stand in for another.</p>
<section class="counts" aria-label="Facts by evidence label"><p>${plural(facts.length, 'fact')} in section 02</p><ul>${counts}</ul></section>
<section class="open">${openTable}</section>
${section(1, 'scope', 'Scope', 'One clinician, one site, one role', '', `<dl class="facts"><div class="wide"><dt>Clinician</dt><dd>${esc([`${clinician.name}, ${clinician.credential}`, clinician.specialty].filter(Boolean).join(', '))}</dd></div><div><dt>NPI</dt><dd class="mono">${esc(clinician.npi)}</dd></div><div><dt>Proposed start</dt><dd>${esc(longDate(role.proposedStart))}</dd></div><div class="wide"><dt>Role</dt><dd>${esc([role.title, role.department].filter(Boolean).join(', '))}</dd></div><div class="wide"><dt>Site</dt><dd>${esc([site.name, site.location].join(', '))}</dd></div>${site.organization ? `<div class="wide"><dt>Organization</dt><dd>${esc(site.organization)}</dd></div>` : ''}<div class="wide"><dt>Prepared by</dt><dd>${esc(document.preparedBy.name)}, ${esc(document.preparedBy.title)}</dd></div></dl><div class="pair"><div><h3>Covered</h3><ul>${document.scope.covers.map(item => `<li>${esc(item)}</li>`).join('')}</ul></div><div><h3>Not covered</h3><ul>${document.scope.excludes.map(item => `<li>${esc(item)}</li>`).join('')}</ul></div></div>`)}
${section(2, 'record', 'Primary-source record', `${settled} of ${plural(facts.length, 'fact')} ${settled === 1 ? 'is' : 'are'} confirmed`, `“Checked at the source” means the issuing source itself was read at the time shown. A clinician’s document stays self-reported until someone confirms it. A yes rests only on checks from the ${plural(days, 'day')} before the as-of time. ${esc(basis)}`, record)}
${section(3, 'compacts', 'Licensure compacts', compactFinding, '', [...applying, ...Object.entries(compacts).filter(([, value]) => value.status !== 'applies')].map(compact).join(''))}
${section(4, 'background', 'Offer and background check', backgroundFinding, '', `<ol class="timeline">${steps}</ol><p class="after"><b>${esc(jurisdiction.name)}.</b> ${esc(jurisdiction.rule)} ${[jurisdiction.citation, jurisdiction.guidance].filter(Boolean).map(citeTyped).join('; ')}.</p>`)}
${section(5, 'health', 'Occupational health', document.occupationalHealth.occ_health_cleared ? 'The office has reported clearance' : 'Clearance has not been reported', '', `<div class="health"><p class="verdict">${document.occupationalHealth.occ_health_cleared ? status('attested', 'Cleared') : status('waiting', 'Pending')}</p><p>This document records only whether occupational health has cleared the clinician, with no health detail. Federal law requires health results to be kept in a separate confidential medical file. ${link('https://uscode.house.gov/us/usc/119-136/t42/s12112/', '42 U.S.C. 12112(d)(3)(B)')}, ${link('https://www.ecfr.gov/current/title-29/subtitle-B/chapter-XIV/part-1630/section-1630.14', '29 CFR 1630.14(b)')}</p></div>`, 'keep')}
${section(6, 'unknown', 'Not known and not in the open items', document.unknowns.length ? `${plural(document.unknowns.length, 'question has', 'questions have')} no answer` : 'Nothing more was recorded', '', unknowns)}
${section(7, 'approval', 'Human approval', approver ? `${decisions[approver.decision][1]} by a named person` : 'No person has signed', '', approval, 'keep')}
${section(8, 'receipt', 'Receipt', 'The signature covers the data file, not this page', '', seal)}
${document.synthetic ? `<aside class="about"><h2>About this sample</h2><p>${esc(document.aboutThisSample)}</p></aside>` : ''}`;
  return { title: `Primary-source hire audit: ${clinician.name}, ${asOf.long}`, running: { subject: clinician.name, kind: 'hire audit' }, body, receipt: { ...receipt, address } };
}
export const files = ['src/structured/hire-audit.mjs', 'schemas/hire-audit.schema.json', 'src/canonical-json.mjs', 'src/receipt.mjs', 'src/qr.mjs'];
