/** What a structured record may not say. Each rule reads every supplied string,
 * including addresses and IDs. A pattern is a backstop: it catches the common
 * case, and the person who prepares the record still has to read it. */
export function* strings(value, at = '') {
  if (typeof value === 'string') yield [at, value];
  else if (value && typeof value === 'object') for (const [key, child] of Object.entries(value)) yield* strings(child, at ? `${at}.${key}` : key);
}
/** Every supplied string except the receipt, which src/receipt.mjs checks itself. */
const supplied = ({ receipt, ...document }) => strings(document);
const isUrl = at => /(?:^|\.)url$/.test(at); const isId = at => /(?:^|\.)(?:id|receiptId|documentId)$/.test(at);
const plain = text => text.normalize('NFKC');
function decoded(text) { try { return decodeURIComponent(text); } catch { return text; } }
/** Words with single spaces, so "fit-test", "fit_test" and "/fit-test/" read alike. */
const words = (at, text) => plain(isUrl(at) ? decoded(text) : text).replace(/[-_/+.,:;=&?()"]+/g, ' ').replace(/\s+/g, ' ');

/* Characters and addresses ----------------------------------------------- */
function characterProblems(document) {
  const found = [];
  for (const [at, text] of supplied(document)) {
    const hidden = text.match(/[\p{C}\p{Zl}\p{Zp}]/u)?.[0];
    if (hidden) found.push(`${at} holds the invisible or broken character U+${hidden.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}. Remove it.`);
    if (!isUrl(at)) continue;
    let url; try { url = new URL(text); } catch { found.push(`${at} is not a web address.`); continue; }
    if (url.username || url.password) found.push(`${at} carries a user name or a password.`);
  }
  return found;
}

/* House copy ------------------------------------------------------------- */
/** Names of people, places and sources are printed as their owners write them. */
const isName = at => /(?:^|\.)(?:name|organization|party)$|(?:citation|guidance|source|citations\.\d+)\.text$/.test(at);
function copyFaults(text) {
  const found = [];
  if (/[\u2012-\u2015]/.test(text)) found.push('a dash that house copy does not use');
  if (/\b(?:free|forever)\b/i.test(text)) found.push('a word that house copy does not use');
  if (/\bRovn\b/.test(text)) found.push('the brand without its macron');
  return found;
}
const copyRule = (document, names) => [...supplied(document)].filter(([at]) => !isUrl(at) && !isId(at) && isName(at) === names).flatMap(([at, text]) => copyFaults(plain(text)).map(fault => `${at} contains ${fault}.`));
/** Supplied words are never edited. In a name or a source title the departure is
 * reported; anywhere else the record is refused. */
export const copyWarnings = document => copyRule(document, true);

/* Personal and health detail --------------------------------------------- */
const officeWords = 'Safety|Care|Access|Financial|Services?|Experience|Relations|Accounts?|Advoca\\w+|Protection|Rights|Flow|Transport';
const identifiers = [
  /\b\d{3}[- ]\d{2}[- ]\d{4}\b/, /\bSSN\b/i, /\bsocial security (?:numbers?|no\b|#|\d)/i,
  /\bDOB\b/i, /\bD\. ?O\. ?B\b/i, /\bdates? of birth\b/i, /\bbirth ?(?:dates?|days?)\b/i, /\bborn\b.{0,24}\d/i,
  /\bMRN\b/i, /\bmedical record (?:numbers?|no\b|#|\d)/i, /\bpatient name\b/i, new RegExp(`\\b[Pp]atients?:? (?!(?:${officeWords})\\b)\\p{Lu}\\p{Ll}+`, 'u'), /\bpatient=/i,
];
function identifierProblems(document) {
  return [...supplied(document)].filter(([at, text]) => { const value = plain(isUrl(at) ? decoded(text) : text); return identifiers.some(pattern => pattern.test(value)) || (!isUrl(at) && !isId(at) && /(?<![\d,.])\d{9}(?![\d,])/.test(value)); })
    .map(([at]) => `${at} looks like a personal identifier that this document must not carry.`);
}
/** Real names of roles, places and enrollment types that hold a clinical word. */
const roleNames = new RegExp(`\\b(?:${[
  '(?:ambulatory |outpatient )?surgery cent(?:er|re)s?', '(?:department|division|section|chief|chair|board|college) of (?:\\w+ )?surgery',
  '(?:general|orthopa?edic|vascular|plastic|thoracic|cardiac|cardiothoracic|colorectal|trauma|oral|hand|pediatric|neurological|transplant|bariatric) surgery',
  'diagnostic (?:radiology|imaging|testing|laborator(?:y|ies)|medical sonograph\\w+|services)', 'x ray (?:technolog\\w+|technicians?)',
  'medical toxicology', 'opioid treatment programs?', 'cancer (?:center|institute|program)s?', 'hiv specialist', 'mass immuni[sz]\\w+',
].join('|')})\\b`, 'gi');
const clinical = new RegExp(`\\b(?:${[
  'tit(?:er|re)s?', 'vaccin\\w*', 'immuni[sz]\\w*', 'immunity', 'immune', 'tubercul\\w*', 'tb', 'quantiferon', 'ppd', 'hiv', 'hep', 'hepatitis', 'varicella', 'chicken ?pox', 'measles', 'mumps', 'rubella', 'mmr', 'tdap', 'tetanus', 'influenza', 'flu', 'covid\\w*',
  'x rays?', '(?:drug|alcohol|substance) (?:screen|test|panel)\\w*', 'urine', 'toxicology', 'opioids?', 'cannabis', 'marijuana', 'cocaine', '(?:positive|negative) for', 'tested (?:positive|negative)', 'fit test\\w*', 'lab(?:oratory)? results?',
  'diagnos\\w+', 'symptoms?', 'illness(?:es)?', 'treated for', 'surger(?:y|ies)', 'cancer', 'asthma', 'depression', 'anxiety', 'bmi', 'pregnan\\w+', 'disabilit\\w+',
  'medical (?:condition|exemption|history|leave|restriction)s?', 'religious exemptions?', '(?:lifting|duty|work|physical) restrictions?', 'accommodations?', 'fit(?:ness)? for duty', 'workers?[’\']? comp\\w*', 'patient name', 'mrn',
].join('|')})\\b`, 'i');
function healthProblems(document) {
  return [...supplied(document)].flatMap(([at, text]) => { const word = words(at, text).replace(roleNames, ' ').match(clinical)?.[0]; return word ? [`${at} mentions "${word}". Health and patient detail stays in the separate medical file.`] : []; });
}

/* Claims that only a source or a person can make --------------------------- */
const sentences = text => plain(text).split(/(?<=[.!?])\s+/);
export const namesBrand = text => /\br[oō]vn\b/i.test(plain(text));
function claimProblems(document) {
  const found = [];
  for (const [at, text] of supplied(document)) {
    if (sentences(text).some(sentence => namesBrand(sentence) && /\b(?:verif|certif|confirm|check|validat|attest)\w*/i.test(sentence))) found.push(`${at} says or suggests that a fact was verified by Rōvn. Name the source or the organization that checked it.`);
    const row = document.facts?.[at.match(/^facts\.(\d+)\./)?.[1]]?.evidence;
    const label = plain(text).match(/checked at (?:the )?source|verified by the organi[sz]ation|primary[- ]source[- ]verified/i)?.[0];
    if (label && !(/^checked/i.test(label) && row === 'source_checked') && !(/^verified/i.test(label) && row === 'organization_verified')) found.push(`${at} uses the evidence label "${label}" for something that does not carry it.`);
  }
  return found;
}
/** One answer may never stand in for three, and there is no score. */
export const verdictWord = text => plain(text).match(/\b(?:scor(?:e|es|ed|ing)|readiness|overall|percent ready|ready to (?:hire|start|work|go)|(?:fully|all) (?:credentialed|clear(?:ed)?|verified|compliant)|cleared to (?:work|practice|start|bill|hire)|(?:all|both) (?:three |3 |of the )?answers|good to go)\b|\d ?%/i)?.[0];

const count = '(?:\\d+|an?|one|two|three|four|five|six|seven|eight|nine|ten|twelve|thirty|sixty|ninety|a few|several|some)';
export const duration = new RegExp(`\\b${count}(?: (?:to|or|and) ${count})? (?:business |calendar |working )?(?:hour|day|week|month|year)s?\\b`, 'i');
const forecast = /\b(?:will|shall|should|expect\w*|usually|typically|normally|generally|probably|likely|takes?|anticipat\w+|estimat\w+)\b/i;
const months = 'January|February|March|April|May|June|July|August|September|October|November|December';
export const monthNames = months;
/** The sentence that promises a time the record gives no basis for, if any. */
export function unsupportedForecast(text, today) {
  const later = sentence => [...sentence.matchAll(new RegExp(`\\b(${months}) (?:(\\d{1,2}), )?(\\d{4})\\b|\\b(\\d{4}-\\d{2}-\\d{2})\\b`, 'g'))].some(([, month, date, year, iso]) => (iso ?? `${year}-${String(months.split('|').indexOf(month) + 1).padStart(2, '0')}-${(date ?? '28').padStart(2, '0')}`) > today);
  return sentences(text).find(sentence => forecast.test(sentence) && (duration.test(sentence) || later(sentence)));
}

export function sharedProblems(document) {
  const problems = [...characterProblems(document), ...copyRule(document, false).map(problem => `${problem} Change the wording.`), ...identifierProblems(document), ...healthProblems(document), ...claimProblems(document)];
  if (document.synthetic && !document.aboutThisSample) problems.push('aboutThisSample is required in a synthetic document.');
  if (!document.synthetic && document.aboutThisSample) problems.push('aboutThisSample belongs only in a synthetic document.');
  return problems;
}
