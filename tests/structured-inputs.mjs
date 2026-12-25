/** Short, typical and stress records for the structured families. Everything is
 * invented, every record is marked synthetic, and every NPI fails its check digit. */
import fs from 'node:fs/promises';
import { signDocument, syntheticPrivateKey } from '../src/receipt.mjs';
import { holdUps } from '../src/structured/hire-audit.mjs';

export const example = async name => JSON.parse(await fs.readFile(new URL(`../examples/professional/${name}.json`, import.meta.url), 'utf8'));
/** Change a copy. The callback edits it in place. */
export const changed = (document, edit) => { const copy = structuredClone(document); edit(copy); return copy; };
export const signed = document => signDocument(document, { privateKey: syntheticPrivateKey(), signedAt: '2026-12-31T18:00:00Z' });

const longName = 'Maximiliana Wilhelmina Bartholomea Featherstonehaugh Cholmondeley Placeholder of the Extraordinarily Long Example Family Name Registry';
const unbroken = 'Placeholdersonvillechesterfieldshireburghtonhamptonstead';
const longStatute = 'Example Consolidated Statutes, Title 24 (Government, State), Article 60 (Interstate Compacts and Agreements), Part 36, Section 24-60-3602, Compact Section 5, subsections (a)(1)(i) through (d)(4)(viii), as amended by Example Session Laws, Chapter 418, Section 27, effective January 2, 2024, and as construed together with Example Administrative Code 3.7.2-114(b)(6)(ii)(C)';
const longUrl = `https://www.example.gov/${'department-of-examples/'.repeat(9)}verification?query=${'placeholder'.repeat(8)}`;
const statute = { type: 'statute', text: longStatute, url: longUrl };
const pad = number => String(number).padStart(3, '0');

export async function hireAudits() {
  const typical = await example('hire-audit-physician'); const nurse = await example('hire-audit-nurse');
  const short = changed(typical, copy => {
    delete copy.receipt; delete copy.clinician.specialty; delete copy.site.organization; delete copy.role.department;
    copy.documentId = 'SYN-SHORT'; copy.facts = [copy.facts[0]]; copy.facts[0].source = { name: 'CMS NPI Registry' }; copy.facts[0].gates = ['start', 'practice'];
    for (const name of ['start', 'practice']) copy.answers[name] = { answer: 'yes', statement: 'On file.', restsOn: ['F1'], waitingOn: [] };
    copy.answers.bill = { answer: 'not_applicable', statement: 'Not billed.', restsOn: [], waitingOn: [] };
    copy.compacts.imlc = { status: 'not_applicable', reason: 'The state license is already held.' };
    copy.scope.covers = ['This role']; copy.scope.excludes = ['Other roles']; copy.unknowns = [];
    copy.approver = { name: 'Morgan Placeholder', title: 'CNO', authority: 'Example policy.', personallyReviewed: true, decision: 'approved', statement: 'Approved.', decidedAt: '2026-12-14T16:00:00-07:00' };
  });
  const stress = changed(typical, copy => {
    delete copy.receipt;
    copy.documentId = 'SYN-STRESS-DOCUMENT-ID-2026-0001';
    copy.clinician = { name: longName, credential: 'MD, PhD, MPH, FACP, FHM', specialty: 'Internal medicine, hospital medicine and clinical informatics', npi: '1234567890' };
    copy.site = { name: `${unbroken} Regional Medical Center and Affiliated Example Hospitals`, location: `${unbroken}, Colorado`, organization: `${unbroken} Integrated Delivery Network of the Example Mountain West` };
    copy.role.title = 'Associate Medical Director for Hospital Medicine, Transitional Care and Observation Services';
    copy.preparedBy = { name: longName, title: 'Director of Medical Staff Services and Provider Enrollment' };
    copy.scope.statement = `Three separate questions about ${unbroken} in this role, at this site, on this date, under the present record, with every open item below still open and with no other site, role or payer taken into account by any of the answers printed below.`.slice(0, 259);
    copy.scope.covers = Array.from({ length: 9 }, (_, index) => `Example record group ${index + 1}, with ${longStatute.slice(0, 160)}`);
    const template = copy.facts[1];
    const evidence = ['source_checked', 'organization_verified', 'self_reported', 'pending', 'expired', 'conflicting'];
    const method = { source_checked: 'issuer_data_service', organization_verified: 'organization_review', self_reported: 'clinician_document', pending: 'not_checked', expired: 'organization_review', conflicting: 'issuer_reply' };
    copy.facts = Array.from({ length: 60 }, (_, index) => {
      const label = evidence[index % 6]; const unseen = label === 'pending';
      return { ...template, id: `F${index + 1}`, group: `Example record group ${Math.floor(index / 11) + 1}`, fact: index % 7 ? `Example record ${index + 1}` : `Example record ${index + 1} held under the name ${longName}`, finding: index % 5 ? 'Recorded as supplied.' : `Recorded as supplied under ${longStatute}`,
        source: index % 4 ? { name: 'Example Board', url: 'https://board.example.gov/lookup' } : { name: `${unbroken} State Board of Examples`, url: longUrl }, method: method[label], checkedAt: unseen ? null : '2026-12-14T08:09:00-07:00', sourceDataAsOf: null,
        validUntil: label === 'expired' ? '2026-11-30' : null, evidence: label, gates: ['start', 'practice', 'bill'], outcome: ['source_checked', 'organization_verified'].includes(label) ? 'clear' : label === 'conflicting' ? 'adverse' : 'open', receiptId: unseen ? null : index % 9 ? `syn-row-${pad(index + 1)}` : `syn-row-${pad(index + 1)}-${'0123456789abcdef'.repeat(3)}`,
        next: !['source_checked', 'organization_verified'].includes(label) ? { action: index % 2 ? 'Ask again.' : `Ask the issuer for the dated record required by ${longStatute.slice(0, 200)}`, owner: index % 2 ? 'Riley Placeholder' : longName, due: index % 4 ? '2026-12-18' : null } : null };
    });
    const sure = copy.facts.filter(fact => fact.evidence === 'source_checked').map(fact => fact.id);
    copy.compacts.nlc = { status: 'applies', finding: `Example finding. ${longStatute}`, citations: [statute, statute], deadline: { label: 'Apply in the new primary state of residence by', fromFact: 'F2', from: '2026-11-02', days: 60, by: '2027-01-01', citation: statute }, steps: Array.from({ length: 6 }, (_, index) => ({ step: `Example step ${index + 1}. ${longStatute.slice(0, 180)}`, fact: null, owner: longName, due: index % 2 ? null : '2026-12-20', citation: statute, eta: index % 2 ? null : { estimate: '7 to 10 business days after the board has the whole file', basis: `Published average. ${longStatute}`, source: statute, sourceDate: '2026-07-08' } })) };
    copy.compacts.imlc = { ...copy.compacts.nlc, deadline: null };
    copy.background.jurisdiction = { name: 'Example City and County, Colorado', rule: longStatute, citation: statute, guidance: { ...statute, type: 'agency_guidance' } };
    copy.background.preAdverseNotice = { status: 'recorded', at: '2026-12-08T09:00:00-07:00', note: `Sent with a copy of the report and the summary of rights. ${longStatute}` };
    copy.background.disputeWindow = { status: 'recorded', opensAt: '2026-12-08T09:00:00-07:00', closesAt: '2026-12-22T17:00:00-07:00', basis: `Example policy sets this window. ${longStatute}`, citation: { ...statute, type: 'organization_policy' } };
    copy.background.authorization = { status: 'missing', next: { action: 'Find the signed authorization.', owner: longName, due: null } };
    copy.occupationalHealth.occ_health_cleared = false;
    copy.unknowns = Array.from({ length: 12 }, (_, index) => ({ item: `Example question ${index + 1} about ${unbroken}`, why: longStatute, next: { action: 'Ask again.', owner: longName, due: '2026-12-22' } }));
    copy.approver = { name: longName.replace('Maximiliana', 'Bartholomew'), title: 'Chief Medical Officer and Senior Vice President for Example Clinical Affairs', authority: `Example bylaws. ${longStatute}`, personallyReviewed: true, decision: 'approved_with_conditions', statement: `Example conditions. ${longStatute}`, decidedAt: '2026-12-14T17:00:00-07:00' };
    // What holds an answer up is derived, so the record can only repeat it.
    const holds = holdUps(copy);
    for (const name of ['start', 'practice', 'bill']) copy.answers[name] = { answer: 'not_yet', statement: `The record is not complete. ${longStatute}`.slice(0, 419), restsOn: sure, waitingOn: holds[name] };
  });
  // Two steps out of order, whose longer advice fills the end of page one.
  const late = changed(nurse, copy => {
    for (const [step, at] of [['disclosure', '2026-12-16T08:00:00-07:00'], ['authorization', '2026-12-16T09:00:00-07:00']]) copy.background[step] = { status: 'recorded', at, note: 'Recorded.' };
    copy.answers.start.waitingOn.push('disclosure');
  });
  return { short: signed(short), typical, nurse, late: signed(late), stress: signed(stress) };
}

export async function briefs() {
  const typical = await example('revalidation-brief');
  const short = changed(typical, copy => {
    copy.documentId = 'SYN-BRIEF-SHORT'; copy.headline = 'One date is missing'; copy.figures = {};
    copy.truths = [{ figure: 'count.listed', text: 'enrollment is listed.' }]; copy.exposures = [{ figure: 'amount.undated', text: 'has no date shown.' }];
    copy.enrollments = [copy.enrollments.find(row => row.due.status === 'blank')]; copy.clocks = [{ ...copy.clocks[2], item: `Clinic application, ${copy.enrollments[0].id}` }]; copy.rules = [copy.rules[0]]; copy.unknowns = [];
    copy.decisions = [{ ...copy.decisions[0], atStake: null, decision: 'Name an owner', why: 'Nobody owns it.', recommendation: 'Name one.', ifNotDecided: 'It stays open.' }];
  });
  const stress = changed(typical, copy => {
    copy.documentId = 'SYN-STRESS-DOCUMENT-ID-2026-0002';
    copy.organization = { name: `${unbroken} Integrated Delivery Network of the Example Mountain West`, location: `${unbroken}, Colorado` };
    copy.reader = { name: longName, title: 'Executive Vice President, Chief Financial Officer and Treasurer' }; copy.preparedBy = copy.reader;
    copy.headline = `${unbroken} has open enrollments, no owner for most of them, and one hospital application that is not ready to file before the date the list shows for it`;
    copy.figures.staffHours = { label: 'Example staff hours left to finish every open application in this brief', value: 1234567.89, unit: 'hours', basis: { type: 'modeled', assumption: `Example assumption. ${longStatute}` } };
    const names = Object.keys(copy.figures); const text = `{{amount.near}} of {{amount.dated}} is near, {{staffHours}} are left, and ${unbroken} has not said when it will act on any of the open applications listed below.`;
    copy.truths = ['count.listed', 'clock.total', 'amount.dated', names[0]].map(figure => ({ figure, text })); copy.exposures = ['amount.near', 'amount.undated', 'amount.pastDue'].map(figure => ({ figure, text }));
    const due = [{ status: 'dated', date: '2026-10-31' }, { status: 'dated', date: '2027-01-31' }, { status: 'dated', date: '2028-02-29' }, { status: 'tbd' }, { status: 'blank' }];
    const basis = [{ type: 'measured', source: longStatute, asOf: '2026-11-30' }, { type: 'modeled', assumption: longStatute }, { type: 'unknown', reason: longStatute }];
    copy.enrollments = Array.from({ length: 60 }, (_, index) => ({ ...copy.enrollments[0], id: `E${index + 1}`, name: index % 6 ? `Example Clinic, row ${index + 1}` : longName, kind: index % 6 ? 'Group practice, CMS-855B' : 'Independent diagnostic testing facility enrolled on form CMS-855B', npi: '1234567890', due: due[index % 5], submission: index % 8 ? { status: 'not_started' } : { status: 'submitted', on: '2026-12-01', receiptId: `syn-${'0123456789abcdef'.repeat(3)}` }, monthlyPayments: { value: index % 3 === 2 ? null : index % 3 ? 7 : 999999999, basis: index % 9 ? { ...basis[index % 3], ...(index % 3 === 0 ? { source: 'Example ledger' } : index % 3 === 1 ? { assumption: 'Even split' } : { reason: 'Not read' }) } : basis[index % 3] }, owner: index % 6 ? 'Sam Placeholder' : longName }));
    const [own, held] = [copy.clocks[0].segments[0], copy.clocks[0].segments[1]];
    copy.clocks = Array.from({ length: 12 }, (_, index) => ({ id: `C${index + 1}`, item: `Application E${index + 1} for ${unbroken}`, startedOn: '2026-01-01', readOn: '2026-12-14', totalDays: 347, source: longName, segments: [{ ...own, label: 'Example step one', from: '2026-01-01', to: '2026-01-02' }, { ...held, label: `Waiting on ${unbroken}`, party: longName, from: '2026-01-02', to: '2026-12-13', receipt: { id: `syn-${'0123456789abcdef'.repeat(3)}`, what: longStatute, on: '2026-01-02' } }, { ...own, label: 'Example step three', owner: longName, from: '2026-12-13', to: '2026-12-14' }] }));
    copy.decisions = Array.from({ length: 12 }, (_, index) => ({ id: `D${index + 1}`, decision: `Decide the example question that ${unbroken} has left open since the last brief was read`, why: text, recommendation: text, ifNotDecided: text, atStake: ['amount.near', 'staffHours', null][index % 3], owner: copy.reader, by: '2026-12-31' }));
    copy.rules = Array.from({ length: 12 }, () => ({ rule: longStatute, citation: statute }));
    copy.unknowns = Array.from({ length: 12 }, () => ({ item: `What ${unbroken} will do`, why: 'Nobody has said.', next: { action: 'Ask again.', owner: longName, due: null } }));
  });
  return { short, typical, stress };
}
