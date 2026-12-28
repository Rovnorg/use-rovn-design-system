import test from 'node:test';
import assert from 'node:assert/strict';
import { npiCheckDigitPasses, strings } from '../src/structured/common.mjs';
import { validateStructured } from '../src/structured/index.mjs';
import { bareNumber, calculated } from '../src/structured/revalidation-brief.mjs';
import { holdUps } from '../src/structured/hire-audit.mjs';
import { copyWarnings } from '../src/structured/text-rules.mjs';
import { renderStructuredHtml } from '../src/structured/index.mjs';
import { briefs, changed, example, hireAudits, signed } from './structured-inputs.mjs';

const audit = await example('hire-audit-physician'); const nurse = await example('hire-audit-nurse'); const brief = await example('revalidation-brief');
const refuses = (document, edit, reason) => assert.throws(() => validateStructured(changed(document, edit)), reason, String(edit));
const every = (document, cases) => { for (const [edit, reason] of cases) refuses(document, edit, reason); };
const passingNpi = () => { for (let digit = 0; digit < 10; digit++) if (npiCheckDigitPasses(`199999999${digit}`)) return `199999999${digit}`; };

test('the examples and the short, typical, late and stress records are valid and synthetic', async () => {
  const all = [...Object.values(await hireAudits()), ...Object.values(await briefs())];
  assert.equal(all.length, 8);
  for (const document of all) { assert.equal(validateStructured(document), document); assert.equal(document.synthetic, true); }
  assert.ok((await hireAudits()).stress.facts.length >= 60); assert.ok((await briefs()).stress.enrollments.length >= 60);
});

test('occupational health is one boolean, and every other health field is refused', () => {
  for (const field of ['titer', 'tb_result', 'vaccination_status', 'drug_screen', 'fit_test_date', 'exemption_reason', 'provider', 'date', 'notes']) refuses(audit, copy => { copy.occupationalHealth[field] = 'x'; }, new RegExp(`occupationalHealth\\.${field} is not allowed here`));
  for (const value of ['true', 'cleared', 1, null]) refuses(audit, copy => { copy.occupationalHealth.occ_health_cleared = value; }, /occ_health_cleared must be boolean/);
  every(audit, [
    [copy => { copy.occupationalHealth = {}; }, /occ_health_cleared is required/],
    [copy => { copy.healthNotes = 'x'; }, /healthNotes is not allowed/],
    [copy => { copy.clinician.dateOfBirth = '1980-01-01'; }, /clinician\.dateOfBirth is not allowed/],
    [copy => { copy.clinician.ssn = 'x'; }, /clinician\.ssn is not allowed/],
    [copy => { copy.facts[0].patient = 'x'; }, /facts\.0\.patient is not allowed/],
  ]);
  // The same detail hidden in a permitted sentence.
  for (const text of ['MMR titer is low.', 'Vaccination record on file.', 'Drug screen negative.', 'QuantiFERON pending.', 'Diagnosis disclosed.', 'Patient name removed.']) refuses(audit, copy => { copy.facts[5].finding = text; }, /Health and patient detail stays in the separate medical file/);
  for (const text of ['SSN 000-12-3456', 'Date of birth on file']) { refuses(audit, copy => { copy.facts[5].finding = text; }, /personal identifier/); refuses(brief, copy => { copy.unknowns[0].why = text; }, /personal identifier/); }
  refuses(brief, copy => { copy.enrollments[0].patients = []; }, /patients is not allowed/);
});

test('the three answers stay separate, carry no score, and yes needs confirmed evidence', () => {
  every(audit, [
    [copy => { copy.score = 92; }, /score is not allowed/], [copy => { copy.answers.overall = copy.answers.start; }, /answers\.overall is not allowed/],
    [copy => { copy.answers.practice.score = 0.8; }, /score is not allowed/], [copy => { delete copy.answers.bill; }, /answers\.bill is required/],
    [copy => { copy.answers.practice = { answer: 'yes', statement: 'x', restsOn: ['F4'], waitingOn: [] }; }, /rests on F4, which nobody has confirmed/],
    [copy => { copy.answers.start.restsOn = []; }, /is yes but rests on no fact/], [copy => { copy.answers.start.waitingOn = ['F3']; }, /is yes but still waits on F3/],
    [copy => { copy.answers.bill.waitingOn = []; }, /must name what it waits on/], [copy => { copy.answers.start.restsOn = ['F99']; }, /F99, which is not a fact/],
    [copy => { copy.occupationalHealth.occ_health_cleared = false; }, /cannot be yes while occupational health is pending/],
    [copy => { copy.background.authorization = { status: 'missing', next: { action: 'Find it.', owner: 'Riley Placeholder', due: null } }; }, /cannot be yes while a background check step is missing/],
    [copy => { copy.background.authorization.at = '2026-12-03T09:20:00-07:00'; }, /missing or out of order/],
    [copy => { copy.answers.practice.answer = 'not_applicable'; }, /practice cannot be not_applicable/],
  ]);
});

test('an evidence label must match how the fact was checked', () => {
  every(audit, [
    [copy => { copy.facts[0].method = 'clinician_document'; }, /source_checked, which needs one of these methods/],
    [copy => { copy.facts[0].method = 'organization_review'; }, /source_checked, which needs one of these methods/],
    [copy => { copy.facts[0].receiptId = null; }, /needs checkedAt and receiptId/], [copy => { copy.facts[0].checkedAt = null; }, /needs checkedAt and receiptId/],
    [copy => { copy.facts[0].checkedAt = '2026-12-14T15:31:00-07:00'; }, /checked after the as-of time/],
    [copy => { copy.facts[0].evidence = 'verified'; }, /evidence must be/], [copy => { delete copy.facts[0].evidence; }, /evidence is required/],
    [copy => { copy.facts[1].validUntil = '2026-12-01'; }, /its evidence must be expired/], [copy => { copy.facts[11].validUntil = '2027-01-01'; }, /validUntil date has not passed/],
    [copy => { copy.facts[2].next = null; }, /pending and needs a next step/], [copy => { copy.facts[1].id = 'F1'; }, /F1 is used twice/],
    [copy => { copy.facts[0].finding = 'Verified by Rōvn.'; }, /Name the source or the organization/],
    [copy => { copy.facts[0].source.url = 'http://example.gov'; }, /url/],
  ]);
});

test('an estimate needs its basis, a deadline must add up, and missing is never the same as not applicable', () => {
  every(audit, [
    [copy => { copy.compacts.imlc.steps[1].eta = { estimate: '5 days' }; }, /eta\.basis is required/], [copy => { delete copy.compacts.imlc.steps[1].eta.source; }, /eta\.source is required/],
    [copy => { delete copy.compacts.imlc.steps[0].citation; }, /citation is required/], [copy => { delete copy.compacts.imlc.steps[0].owner; }, /owner is required/],
    [copy => { copy.compacts.nlc = { status: 'not_applicable' }; }, /nlc\.reason is required/],
    [copy => { copy.background.preAdverseNotice = { status: 'not_applicable' }; }, /reason is required/], [copy => { copy.background.preAdverseNotice = { status: 'missing', reason: 'x' }; }, /next is required/],
    [copy => { copy.background.disputeWindow = { status: 'recorded', opensAt: '2026-12-08T09:00:00-07:00', closesAt: '2026-12-15T09:00:00-07:00' }; }, /disputeWindow\.basis is required/],
    [copy => { delete copy.background.disclosure; }, /disclosure is required/], [copy => { copy.background.reportOrdered.at = '2026-12-20T09:00:00-07:00'; }, /recorded after the as-of time/],
  ]);
  refuses(nurse, copy => { copy.compacts.nlc.deadline.by = '2027-01-02'; }, /plus 60 days is not 2027-01-02/);
});

test('only a named person approves, and only after the as-of time', () => {
  const person = { name: 'Morgan Placeholder', title: 'Chief Medical Officer', authority: 'Example bylaws.', personallyReviewed: true, decision: 'approved', statement: 'Approved.', decidedAt: '2026-12-14T16:00:00-07:00' };
  assert.ok(validateStructured(changed(audit, copy => { copy.approver = { ...person }; })));
  for (const name of ['AI', 'Approval Bot', 'Automated review', 'Rōvn', 'Scoring algorithm', 'Hiring software']) refuses(audit, copy => { copy.approver = { ...person, name }; }, /Software never approves a hire/);
  refuses(audit, copy => { copy.approver = { ...person, title: 'AI agent' }; }, /Software never approves/);
  for (const field of Object.keys(person)) refuses(audit, copy => { copy.approver = { ...person }; delete copy.approver[field]; }, new RegExp(`approver\\.${field} is required`));
  refuses(audit, copy => { copy.approver = { ...person, automated: true }; }, /automated is not allowed/);
  refuses(audit, copy => { copy.approver = { ...person, decidedAt: '2026-12-14T09:00:00-07:00' }; }, /earlier than the as-of time/);
  refuses(audit, copy => { delete copy.approver; }, /approver is required/);
});

test('synthetic records need an NPI that fails its check digit, and real ones need one that passes', async () => {
  const valid = passingNpi(); assert.ok(valid);
  refuses(audit, copy => { copy.clinician.npi = valid; }, /passes the NPI check digit/); refuses(brief, copy => { copy.enrollments[3].npi = valid; }, /enrollments E4 npi passes/);
  const real = copy => { copy.synthetic = false; delete copy.aboutThisSample; copy.receiptLink.status = 'not_confirmed'; };
  refuses(audit, real, /clinician\.npi fails the NPI check digit/);
  assert.ok(validateStructured(changed(audit, copy => { real(copy); copy.clinician.npi = valid; })));
  every(audit, [
    [copy => { delete copy.aboutThisSample; }, /aboutThisSample is required/], [copy => { copy.receiptLink = { status: 'service_answered', checkedAt: '2026-12-14T16:00:00-07:00' }; }, /"synthetic" in a synthetic document/],
    // The address holds the hash of the record, so no record can say that its own address opened.
    [copy => { copy.receiptLink = { status: 'confirmed_live', checkedAt: '2026-12-14T16:00:00-07:00' }; }, /receiptLink\.status must be/],
    [copy => { copy.receiptLink.checkedAt = '2026-12-14T16:00:00-07:00'; }, /null unless it was/], [copy => { copy.asOf.at = '2026-12-14T15:30:00-05:00'; }, /was at GMT-07:00 then/], [copy => { copy.asOf.timeZone = 'Mountain'; }, /not an IANA time zone/],
  ]);
  for (const document of [audit, nurse, brief]) for (const [at, text] of strings(document)) for (const number of text.match(/\b\d{10}\b/g) ?? []) assert.ok(!npiCheckDigitPasses(number), `${at} ${number}`);
});

test('the brief refuses a number with no basis', () => {
  every(brief, [
    [copy => { copy.figures.extra = { label: 'Extra', value: 5, unit: 'count' }; }, /figures\.extra\.basis is required/],
    [copy => { copy.figures.extra = { label: 'Extra', value: 5, unit: 'count', basis: { type: 'unknown', reason: 'x' } }; }, /has a value but its basis is unknown/],
    [copy => { copy.figures.extra = { label: 'Extra', value: null, unit: 'count', basis: { type: 'measured', source: 'x', asOf: '2026-12-01' } }; }, /has no value, so its basis must be unknown/],
    [copy => { copy.figures.extra = { label: 'Extra', value: 5, unit: 'count', basis: { type: 'measured', source: 'x' } }; }, /basis\.asOf is required/],
    [copy => { copy.figures.extra = { label: 'Extra', value: 5, unit: 'count', basis: { type: 'modeled' } }; }, /basis\.assumption is required/],
    [copy => { copy.figures.extra = { label: 'Extra', value: 5, unit: 'count', basis: { type: 'measured', source: 'x', asOf: '2026-12-20' } }; }, /measured after the as-of date/],
    [copy => { copy.figures.extra = { label: 'About 9 things', value: null, unit: 'count', basis: { type: 'unknown', reason: 'x' } }; }, /figures\.extra\.label has the number "9"/],
    [copy => { copy.figures.extra = { label: 'Extra', value: 5.25, unit: 'usd', basis: { type: 'modeled', assumption: 'x' } }; }, /whole dollars/],
    [copy => { copy.enrollments[0].monthlyPayments.value = -5; }, /from zero to below one billion/],
    [copy => { delete copy.enrollments[0].monthlyPayments.basis; }, /monthlyPayments\.basis is required/],
    [copy => { copy.enrollments[0].monthlyPayments.basis = { type: 'unknown', reason: 'x' }; }, /has a value but its basis is unknown/],
    [copy => { copy.headline = 'We lose $4.2M a month'; }, /headline has the number "\$4\.2M" with no basis/], [copy => { copy.truths[0].text = 'of 40 enrollments.'; }, /truths\.0\.text has the number "40"/],
    [copy => { copy.decisions[0].why = 'It costs 12% more.'; }, /decisions D1 why has the number "12%"/], [copy => { copy.unknowns[0].why = 'About 3 calls.'; }, /unknowns\.0\.why has the number "3"/],
    [copy => { copy.decisions[0].why = 'It costs {{lost}}.'; }, /\{\{lost\}\}, which is not a figure/], [copy => { copy.exposures[0].figure = 'lost'; }, /figure lost, which does not exist/],
  ]);
  for (const text of ['Due January 31, 2027 under 42 CFR 424.515(d).', 'Form CMS-855A for E10 and C2.', 'Dated 2026-12-14.', '{{count.listed}} rows']) assert.equal(bareNumber(text), undefined, text);
});

test('the two clocks cover every day once, need a receipt for a hold, and add up to the total', () => {
  every(brief, [
    [copy => { copy.clocks[0].totalDays += 1; }, /70 controllable plus 20 external days is 90, not the stated total of 91/],
    [copy => { delete copy.clocks[0].segments[1].receipt; }, /receipt is required/], [copy => { copy.clocks[0].segments[1].receipt.on = '2026-10-01'; }, /must date from the hold/],
    [copy => { copy.clocks[0].segments[1].from = '2026-10-22'; }, /Every day belongs to exactly one clock/], [copy => { copy.clocks[0].segments[1].from = '2026-10-18'; }, /Every day belongs to exactly one clock/],
    [copy => { copy.clocks[0].segments.pop(); }, /last segment ends on/], [copy => { copy.clocks[0].segments[0].receipt = { id: 'syn-1', what: 'x', on: '2026-10-01' }; }, /receipt is not allowed/],
  ]);
  const figures = calculated(brief);
  for (const clock of brief.clocks) assert.equal(figures[`clock.${clock.id}.controllable`].value + figures[`clock.${clock.id}.hold`].value, clock.totalDays);
  assert.equal(figures['clock.controllable'].value + figures['clock.hold'].value, brief.clocks.reduce((sum, clock) => sum + clock.totalDays, 0));
});

test('totals are added up from the rows, and an unknown amount makes a total a minimum', () => {
  const figures = calculated(brief); const open = brief.enrollments.filter(row => row.submission.status !== 'approved');
  assert.deepEqual([figures['count.listed'].value, figures['count.dated'].value, figures['count.tbd'].value, figures['count.blank'].value], [12, 7, 2, 2]);
  assert.equal(figures['count.dated'].value + figures['count.tbd'].value + figures['count.blank'].value, open.length);
  assert.equal(figures['amount.near'].value, 1940000 + 612000 + 18500); assert.equal(figures['amount.near'].atLeast, false);
  assert.equal(figures['amount.undated'].atLeast, true); assert.match(figures['amount.undated'].basis.from, /so this is a minimum/);
  // A row with no due date is never counted as compliant, exempt or past due.
  const blank = calculated(changed(brief, copy => { for (const row of copy.enrollments) row.due = { status: 'blank' }; }));
  assert.equal(blank['count.dated'].value, 0); assert.equal(blank['count.pastDue'].value, 0); assert.equal(blank['count.blank'].value, open.length);
  every(brief, [[copy => { copy.decisions[0].owner = { name: 'Dana Placeholder' }; }, /owner\.title is required/], [copy => { delete copy.decisions[0].by; }, /by is required/], [copy => { copy.enrollments[0].submission = { status: 'submitted' }; }, /receiptId is required/], [copy => { copy.enrollments[0].due = { status: 'exempt' }; }, /due/]]);
});

/** Accepted by an earlier version of these rules, and printed. */
test('health detail and personal identifiers are refused in every field of both families', () => {
  const health = ['TB skin test positive, chest x-ray ordered.', 'HIV positive.', 'Urine toxicology positive for opioids.', 'Flu shot declined for religious reasons.', 'Non-immune to measles and rubella.', 'Immune titre low', 'N95 fit-test failed', 'On medical leave for back surgery.', 'Fitness for duty: cleared with a 20 pound lifting restriction.', 'Positive for THC.', 'BMI 41.', 'Depression noted.', 'Chest x-ray abnormal.', 'Dr. Fixture has a hepatitis diagnosis and is on medical leave.', 'Hepatitis B non-responder, drug screen positive', 'Released with work restrictions.', 'Under a duty restriction', 'Reasonable accommodation requested'];
  const places = [[audit, copy => copy.facts[5], 'finding'], [audit, copy => copy.clinician, 'specialty'], [audit, copy => copy.clinician, 'credential'], [audit, copy => copy.role, 'department'], [audit, copy => copy.site, 'organization'], [audit, copy => copy.preparedBy, 'title'], [brief, copy => copy.unknowns[0], 'why'], [brief, copy => copy.enrollments[0], 'name'], [brief, copy => copy.enrollments[0].monthlyPayments.basis, 'source']];
  for (const [document, find, key] of places) for (const text of health) refuses(document, copy => { find(copy)[key] = text.slice(0, 60); }, /Health and patient detail stays in the separate medical file/);
  every(audit, [
    [copy => { copy.clinician.credential = 'MD, HIV diagnosis'; }, /clinician\.credential mentions "HIV"/], [copy => { copy.role.department = 'Varicella vaccine refused'; }, /role\.department mentions/],
    [copy => { copy.facts[1].source.url = 'https://example.gov/drug-screen/positive?patient=Jane'; }, /source\.url mentions "drug screen"/], [copy => { copy.facts[1].receiptId = 'drug-test-positive'; }, /receiptId mentions "drug test"/],
  ]);
  const identifiers = ['DOB 04/12/1984.', 'DOB: 1984-04-12.', 'D.O.B. on file', 'Born April 12, 1984.', 'Birth date 04/12/1984', 'SSN 123456789.', 'SSN 123 45 6789', 'Reported as 000-12-3456', 'Social Security number on file', 'Number 123456789 on file', 'Medical record no. 00451', 'MRN 7', 'Patient Jane Roe complained.', 'Patient: Jane Roe'];
  for (const text of identifiers) { refuses(audit, copy => { copy.facts[5].finding = text; }, /personal identifier/); refuses(brief, copy => { copy.unknowns[0].why = text; }, /personal identifier/); }
  // Ordinary role, place and enrollment names hold some of the same words.
  for (const title of ['Chief of Surgery', 'Director of Patient Safety', 'Vice President, Patient Experience', 'Diagnostic Radiology Lead', 'Chief, Division of Vascular Surgery']) assert.ok(validateStructured(changed(audit, copy => { copy.preparedBy.title = title; })), title);
  for (const kind of ['Ambulatory surgical center, CMS-855B', 'Independent diagnostic testing facility, CMS-855B', 'Opioid treatment program, CMS-855B', 'Mass immunization roster biller, CMS-855B']) assert.ok(validateStructured(changed(brief, copy => { copy.enrollments[0].kind = kind; })), kind);
});

test('invisible characters, broken addresses and house copy faults are refused with the field that holds them', () => {
  const hidden = { 'zero width space': '\u200b', 'direction override': '\u202e', isolate: '\u2066', NUL: '\0', 'line break': '\n', tab: '\t', 'line separator': '\u2028', 'soft hyphen': '\u00ad', 'byte order mark': '\ufeff', 'lone surrogate': '\ud800', 'private use': '\ue000' };
  for (const [name, character] of Object.entries(hidden)) for (const [document, edit] of [[audit, copy => { copy.facts[5].finding = `Letter${character} on file.`; }], [audit, copy => { copy.preparedBy.name = `Jordan${character} Placeholder`; }], [brief, copy => { copy.unknowns[0].why = `Not${character} read.`; }]]) assert.throws(() => validateStructured(changed(document, edit)), /(?:invisible or broken character U\+|must match|format)/, name);
  for (const name of ['\u200b', ' ', '123', '...']) refuses(audit, copy => { copy.preparedBy.name = name; }, /preparedBy\.name/);
  every(audit, [
    [copy => { copy.facts[1].source.url = 'https://[::1'; }, /facts\.1\.source\.url is not a web address/], [copy => { copy.facts[1].source.url = 'https://user:pw@example.gov/'; }, /facts\.1\.source\.url carries a user name or a password/],
    [copy => { copy.facts[1].source.url = 'https://\u202eexample.gov/'; }, /facts\.1\.source\.url/],
  ]);
  const dash = String.fromCharCode(0x2014);
  for (const [document, edit] of [[brief, copy => { copy.headline = `Free revalidation ${dash} forever`; }], [audit, copy => { copy.facts[5].finding = `Read ${dash} confirmed.`; }], [audit, copy => { copy.answers.start.statement = 'Cost free.'; }], [brief, copy => { copy.unknowns[0].why = 'Rovn did not ask.'; }]]) refuses(document, edit, /Change the wording/);
  // A source title belongs to its publisher. It is printed as supplied and reported.
  const titled = changed(brief, copy => { copy.rules[0].citation.text = `Example Free Clinic Rule ${dash} Part 1`; });
  assert.ok(validateStructured(titled)); assert.equal(copyWarnings(titled).length, 2); for (const document of [audit, nurse, brief]) assert.deepEqual(copyWarnings(document), []);
});

test('no sentence credits Rōvn with a check, and no row borrows an evidence label', () => {
  const claims = ['Rōvn verified this license.', 'Verified through Rōvn.', 'Rōvn-verified.', 'Verified by the Rōvn team.', 'Certified by Rōvn.', 'Checked by Rōvn.', 'Confirmed with Rōvn today.', `Verified by Ro\u0304vn.`, 'ROVN VERIFIED', 'Validated in Rōvn.', 'Rōvn attests to this.'];
  for (const text of claims) { refuses(audit, copy => { copy.facts[5].finding = text; }, /Name the source or the organization that checked it/); refuses(audit, copy => { copy.scope.statement = text.padEnd(30, '.'); }, /Name the source or the organization/); refuses(brief, copy => { copy.unknowns[0].why = text; }, /Name the source or the organization/); }
  for (const name of ['Rōvn', 'Ro\u0304vn', 'Rovn Inc.']) for (const at of [0, 5]) refuses(audit, copy => { copy.facts[at].source.name = name; }, /names Rōvn as its source/);
  assert.ok(validateStructured(changed(audit, copy => { copy.preparedBy.title = 'Analyst, Rōvn'; })));
  every(audit, [
    [copy => { copy.facts[3].finding = 'Checked at the source on December 14, 2026.'; }, /uses the evidence label "Checked at the source"/], [copy => { copy.facts[0].finding = 'Verified by the organization.'; }, /uses the evidence label/],
    [copy => { copy.facts[5].finding = 'Primary source verified.'; }, /uses the evidence label/], [copy => { copy.answers.start.statement = 'Checked at the source.'; }, /uses the evidence label/],
  ]);
  assert.ok(validateStructured(changed(audit, copy => { copy.facts[0].finding = 'Checked at the source twice today.'; })));
});

test('the approver is a named person who is not the clinician and states a personal review', () => {
  const person = { name: 'Morgan Placeholder', title: 'Chief Medical Officer', authority: 'Example bylaws.', personallyReviewed: true, decision: 'approved', statement: 'Approved.', decidedAt: '2026-12-14T16:00:00-07:00' };
  const as = change => copy => { copy.approver = { ...person, ...change }; };
  const names = ['ChatGPT', 'Claude', 'GPT-5', 'Copilot', 'Gemini', 'LLM', 'Approval engine', 'Rules Engine', 'Auto-approved', 'Autopilot', 'Virtual Reviewer', 'RovnBot', 'Machine', 'TBD', 'N/A', 'Credentialing Committee', 'Claude Opus', 'Review Agent', 'Medical Staff Office', 'Unknown Unknown'];
  for (const name of names) refuses(audit, as({ name }), /approver must be a named person|approver\.name must be a person’s full name/);
  for (const title of ['Decision engine', 'AI reviewer', 'Large language model', 'Hiring model', 'Workflow automation', 'Credentialing agent', 'System', 'Machine']) refuses(audit, as({ title }), /Software never approves a hire/);
  for (const statement of ['Approved automatically by the model on a rule match.', 'Auto-approved.', 'Approved by the system.', 'Scored by an algorithm.']) refuses(audit, as({ statement }), /Software never approves a hire/);
  refuses(audit, as({ authority: 'Delegated to software.' }), /Software never approves a hire/);
  refuses(audit, as({ name: audit.clinician.name }), /approver is the clinician/); refuses(audit, as({ name: audit.clinician.name.toUpperCase() }), /approver is the clinician/);
  for (const value of [false, 'true', null, undefined]) refuses(audit, as({ personallyReviewed: value }), /personallyReviewed/);
  for (const change of [{ name: 'Claude Placeholder' }, { name: 'Ai Placeholder' }, { title: 'Physician Assistant, Chief of Staff' }, { title: 'System Chief Medical Officer' }, { name: 'José Núñez-Muestra' }]) assert.ok(validateStructured(changed(audit, as(change))), JSON.stringify(change));
});

test('Start stays closed while a background step is skipped, out of order or still running', () => {
  const at = time => ({ status: 'recorded', at: time, note: 'Recorded.' }); const skip = { status: 'not_applicable', reason: 'Not needed.' };
  const notice = copy => { copy.background.preAdverseNotice = at('2026-12-08T09:00:00-07:00'); };
  const window = (copy, closesAt) => { copy.background.disputeWindow = { status: 'recorded', opensAt: '2026-12-08T09:00:00-07:00', closesAt, basis: 'Example policy HR-9 sets this window.', citation: { type: 'organization_policy', text: 'Example policy HR-9', url: 'https://example.com/hr-9' } }; };
  every(audit, [
    [copy => { copy.background.disclosure = skip; copy.background.authorization = skip; }, /background\.disclosure cannot be not_applicable, because the report was ordered/],
    [copy => { copy.background.authorization = skip; }, /background\.authorization cannot be not_applicable/],
    [copy => { copy.background.authorization.at = '2026-12-02T09:00:00-07:00'; }, /missing or out of order/],
    [copy => { notice(copy); window(copy, '2026-12-22T17:00:00-07:00'); }, /answers\.start cannot be yes while the dispute window is open/],
    [notice, /background\.disputeWindow cannot be not_applicable, because a pre-adverse action notice is recorded/],
    [copy => { window(copy, '2026-12-12T17:00:00-07:00'); }, /recorded without a pre-adverse action notice/],
    [copy => { copy.background.conditionalOffer = skip; }, /occ_health_cleared is true, which needs a recorded conditional offer/],
  ]);
  assert.ok(validateStructured(changed(audit, copy => { notice(copy); window(copy, '2026-12-13T17:00:00-07:00'); })), 'a window that has closed holds nothing up');
});

test('a step out of order holds the report or the adverse action, and never asks to correct the record', async () => {
  const at = time => ({ status: 'recorded', at: time, note: 'Recorded.' });
  const window = (opensAt, closesAt) => copy => {
    copy.background.preAdverseNotice = at('2026-12-16T09:00:00-07:00'); copy.answers.start.waitingOn.push('disputeWindow');
    copy.background.disputeWindow = { status: 'recorded', opensAt, closesAt, basis: 'Example policy HR-9 sets this window.', citation: { type: 'organization_policy', text: 'Example policy HR-9', url: 'https://example.com/hr-9' } };
  };
  // Every open item marked out of order: what is late, and what the reader is told to do.
  const rows = async edit => {
    const { html } = await renderStructuredHtml(signed(changed(nurse, edit))); const text = cell => cell.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    assert.doesNotMatch(html, /correct the record/);
    return [...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)].map(([, row]) => Object.fromEntries([...row.matchAll(/data-label="([^"]*)"><div>([\s\S]*?)<\/div>/g)].map(([, head, cell]) => [head, text(cell)]))).filter(row => /Out of order/.test(row.State)).map(row => [row.Item, row['Next step'], row['Holds up']]);
  };
  const report = 'Do not order or use a report until counsel or Human Resources decides whether a new authorization and a new report are needed. No owner named';
  const notice = 'Take no adverse action until counsel or Human Resources decides whether a new notice and window are needed. No owner named';
  // An authorization signed after the report was ordered does not cure that report.
  assert.deepEqual(await rows(copy => { copy.background.authorization = at('2026-12-16T09:00:00-07:00'); }), [['Written authorization Written authorization is recorded after the report was ordered.', report, 'Start']]);
  assert.deepEqual(await rows(copy => { copy.background.disclosure = at('2026-12-16T08:00:00-07:00'); copy.background.authorization = at('2026-12-16T09:00:00-07:00'); copy.answers.start.waitingOn.push('disclosure'); }), [
    ['Written disclosure Written disclosure is recorded after the report was ordered.', report, 'Start'],
    ['Written authorization Written authorization is recorded after the report was ordered.', report, 'Start'],
  ]);
  assert.deepEqual(await rows(window('2026-12-15T09:00:00-07:00', '2026-12-16T17:00:00-07:00')), [['Dispute window The dispute window opens before the pre-adverse action notice.', notice, 'Start']]);
  assert.deepEqual(await rows(window('2026-12-16T12:00:00-07:00', '2026-12-16T10:00:00-07:00')), [['Dispute window The dispute window closes before it opens.', notice, 'Start']]);
});

test('what holds an answer up comes from the facts and steps, and yes needs every one of them settled', async () => {
  assert.deepEqual(holdUps(nurse).start.sort(), ['authorization', 'occ_health_cleared']); assert.deepEqual(holdUps(audit), { start: [], practice: ['F3', 'F4', 'F5', 'F12', 'F13'], bill: ['F15', 'F16'] });
  refuses(nurse, copy => { copy.answers.start.waitingOn = ['authorization']; }, /answers\.start\.waitingOn must also name occ_health_cleared/);
  refuses(nurse, copy => { copy.answers.start.waitingOn = ['occ_health_cleared']; }, /must also name authorization/);
  const yes = (name, ...restsOn) => copy => { copy.answers[name] = { answer: 'yes', statement: 'On file.', restsOn, waitingOn: [] }; };
  every(audit, [
    [yes('practice', 'F6'), /answers\.practice is yes but F3, F4, F5, F12, F13 still hold it up/], [yes('bill', 'F1'), /answers\.bill is yes but F15, F16 still hold it up/],
    [copy => { copy.facts[8].finding = 'Match found on the exclusion list.'; copy.facts[8].outcome = 'adverse'; copy.facts[8].next = { action: 'Resolve the match.', owner: 'Riley Placeholder', due: null }; }, /answers\.start is yes but F9 still holds it up/],
    [copy => { copy.facts[2].outcome = 'clear'; }, /F3 is pending, so its outcome cannot be clear/], [copy => { copy.facts[8].outcome = 'adverse'; }, /F9 holds up .* needs a next step/],
    [copy => { delete copy.facts[0].gates; }, /gates is required/], [copy => { delete copy.facts[0].outcome; }, /outcome is required/], [copy => { copy.facts[0].gates = ['hire']; }, /gates/],
    [copy => { copy.answers.practice.waitingOn = copy.answers.practice.waitingOn.filter(id => id !== 'F4'); }, /answers\.practice\.waitingOn must also name F4/], [copy => { copy.answers.practice.waitingOn.push('F15'); }, /names F15, which does not hold it up/],
    [copy => { copy.answers.start.restsOn.push('F2'); }, /names F2, whose gates do not include start/], [copy => { copy.answers.bill = { answer: 'not_applicable', statement: 'Not billed.', restsOn: [], waitingOn: [] }; }, /not_applicable, but .*F15.* names it in gates/],
    [copy => { copy.facts[8].checkedAt = '2019-01-01T08:00:00-07:00'; }, /F9 was last checked more than 30 days before the as-of time/], [copy => { copy.checkLimit.days = 1; }, /F14 was last checked more than 1 day before/], [copy => { delete copy.checkLimit; }, /checkLimit is required/],
  ]);
  // The printed column says the same thing as the rule, row by row.
  for (const document of Object.values(await hireAudits())) {
    const { html } = await renderStructuredHtml(document); const holds = holdUps(document); const names = { start: 'Start', practice: 'Practice', bill: 'Bill' };
    for (const fact of document.facts.filter(fact => fact.next)) {
      const cell = html.match(new RegExp(`<a href="#${fact.id}">${fact.id}</a></i>[\\s\\S]*?data-label="Holds up"><div>(.*?)</div>`))[1].replace(/<[^>]+>/g, '');
      assert.equal(cell, Object.keys(names).filter(name => holds[name].includes(fact.id)).map(name => names[name]).join(', ') || 'None', `${document.documentId} ${fact.id}`);
    }
    const start = ['Written disclosure', 'Written authorization', 'Occupational health clearance']; // a row that holds up Start never prints None
    for (const [, item, cell] of html.matchAll(/<i><\/i><span><b>([^<]*)<\/b>[\s\S]*?data-label="Holds up"><div>(.*?)<\/div>/g)) if (start.includes(item)) assert.equal(cell, '<b>Start</b>', `${document.documentId} ${item}`);
  }
});

test('no field merges the three answers, gives a score or promises a time without its basis', () => {
  const verdicts = ['All three answers are yes: ready to hire. Readiness score 94%.', 'Overall: READY.', 'This clinician is fully credentialed and cleared to work and bill.', 'Overall ready.', 'Score of 9.', 'All clear.', '100% complete.'];
  for (const text of verdicts) for (const edit of [copy => { copy.answers.start.statement = text; }, copy => { copy.scope.statement = text.padEnd(30, '.'); }, copy => { copy.facts[5].finding = text; }, copy => { copy.unknowns[0].why = text; }, copy => { copy.approver = { name: 'Morgan Placeholder', title: 'CMO', authority: 'Bylaws.', personallyReviewed: true, decision: 'approved', statement: text, decidedAt: '2026-12-14T16:00:00-07:00' }; }]) refuses(audit, edit, /The three answers are not added together, and there is no score/);
  every(audit, [
    [copy => { copy.compacts.imlc.steps[0].step = 'This usually takes 2 to 3 weeks.'; }, /forecasts a time with no basis/], [copy => { copy.facts[2].next.action = 'Colorado will issue the license within 10 days.'; }, /forecasts a time with no basis/],
    [copy => { copy.answers.practice.statement = 'Will be licensed by January 5, 2027.'; }, /forecasts a time with no basis/], [copy => { copy.facts[2].finding = 'The board should answer within two weeks.'; }, /forecasts a time with no basis/],
    [copy => { copy.compacts.imlc.steps[1].eta.basis = '-'; }, /eta\.basis/], [copy => { copy.compacts.imlc.steps[1].due = '2026-12-19'; }, /owner and due date must match the next step of F3/],
    [copy => { delete copy.compacts.imlc.citations; }, /citations is required/], [copy => { delete copy.compacts.imlc.steps[0].citation.type; }, /citation\.type is required/], [copy => { copy.background.jurisdiction.citation.type = 'rule'; }, /citation\.type must be/],
  ]);
  every(nurse, [[copy => { delete copy.compacts.nlc.deadline.fromFact; }, /fromFact is required/], [copy => { copy.compacts.nlc.deadline.fromFact = 'F40'; }, /F40, which is not a fact here/]]);
});

test('near means today to 90 days ahead, and a late filing has its own figure', () => {
  const day = offset => new Date(Date.UTC(2026, 11, 14 + offset)).toISOString().slice(0, 10);
  const one = (offset, status = 'not_started') => calculated(changed(brief, copy => { copy.enrollments = [{ ...copy.enrollments[0], due: { status: 'dated', date: day(offset) }, submission: status === 'not_started' ? { status } : { status, on: '2026-12-05', receiptId: 'syn-1' } }]; }));
  for (const [offset, near, past] of [[-1, 0, 1], [0, 1, 0], [90, 1, 0], [91, 0, 0]]) { const found = one(offset); assert.deepEqual([found['count.near'].value, found['count.pastDue'].value], [near, past], `day ${offset}`); }
  const late = one(-14, 'submitted');
  assert.deepEqual(['count.near', 'count.pastDue', 'count.submittedLate', 'amount.near', 'amount.nearSubmitted', 'amount.submittedLate'].map(name => late[name].value), [0, 0, 1, 0, 0, 1940000]);
  const all = calculated(brief); assert.equal(all['amount.near'].value, all['amount.nearNotSubmitted'].value + all['amount.nearSubmitted'].value);
  assert.deepEqual([all['amount.nearNotSubmitted'].value, all['amount.nearSubmitted'].value, all['count.unowned'].value], [1940000, 630500, 3]);
});

test('the brief refuses rounded, impossible, spelled out and exempting text, and an ID with no row', () => {
  const figure = (value, unit) => copy => { copy.figures.extra = { label: 'Extra', value, unit, basis: { type: 'modeled', assumption: 'x' } }; };
  for (const [value, unit] of [[99.999, 'percent'], [.004, 'percent'], [1.234, 'hours'], [-1, 'hours']]) refuses(brief, figure(value, unit), /more than 2 decimals|negative/);
  for (const [value, unit] of [[-3.7, 'count'], [2.5, 'count'], [-1, 'days'], [1.5, 'days']]) refuses(brief, figure(value, unit), /whole number that is not negative/);
  assert.ok(validateStructured(changed(brief, figure(99.99, 'percent'))));
  every(brief, [
    [copy => { copy.headline = 'We lose E40 million of revenue'; }, /has the number "E40"/], [copy => { copy.headline = 'We lose ½ of revenue'; }, /has the number "½"/], [copy => { copy.headline = 'We lose ٤٠ rows'; }, /has the number/], [copy => { copy.headline = 'We lose ４０ rows'; }, /has the number/],
    [copy => { copy.reader.title = 'CEO, saves $4M'; }, /reader\.title has the number "\$4M"/], [copy => { copy.clocks[0].item = 'Save $4M'; }, /clocks C1 item has the number/], [copy => { copy.enrollments[0].name = 'Save $4M'; }, /enrollments E1 name has the number/], [copy => { copy.clocks[0].segments[0].label = 'Saves 40 hours'; }, /segments\.0\.label has the number/],
    [copy => { copy.unknowns[0].why = 'CMS will deactivate within two weeks.'; }, /has the duration "two weeks" with no basis/], [copy => { copy.decisions[0].ifNotDecided = 'It takes a month.'; }, /has the duration "a month"/],
    [copy => { copy.headline = 'All TBD enrollments are exempt and fully compliant'; }, /does not establish that/], [copy => { copy.unknowns[1].why = 'A blank date means the provider is compliant.'; }, /says "compliant"/], [copy => { copy.unknowns[1].why = 'The row is not due.'; }, /says "not due"/],
    [copy => { copy.decisions[0].atStake = 'lost'; }, /atStake refers to the figure lost/], [copy => { delete copy.decisions[0].atStake; }, /atStake is required/], [copy => { delete copy.rules[0].citation.type; }, /citation\.type is required/],
    [copy => { copy.headline = 'Readiness score is low'; }, /not a score/],
  ]);
  assert.ok(validateStructured(changed(brief, copy => { copy.enrollments[0].name = 'Route 9 Clinic'; })), 'a name keeps its own digits');
});

test('a stand-in due date is refused at once, and a far one prints without a row for every month', { timeout: 20_000 }, async () => {
  for (const date of ['9999-12-31', '9999-11-30', '2066-01-01', '1900-01-01']) refuses(brief, copy => { copy.enrollments[1].due = { status: 'dated', date }; }, /more than 20 years from the as-of date/);
  const { html } = await renderStructuredHtml(changed(brief, copy => { copy.enrollments[1].due = { status: 'dated', date: '2046-12-01' }; }));
  assert.match(html, /May 2027 to November 2046/); assert.match(html, /December 2046/);
});
