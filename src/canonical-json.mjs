/** Canonical JSON as RFC 8785 (JSON Canonicalization Scheme) defines it: no
 * insignificant whitespace, object keys sorted by UTF-16 code unit, and the
 * ECMAScript text for strings and numbers. Two documents have the same canonical
 * text only when they hold the same data. */
export function canonicalize(value, at = '$') {
  if (value === null || typeof value === 'boolean') return String(value);
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error(`${at} is not a JSON number.`);
    return JSON.stringify(value);
  }
  if (typeof value === 'string') {
    if (!value.isWellFormed()) throw new Error(`${at} holds a broken Unicode character.`);
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return `[${Array.from(value, (item, index) => canonicalize(item, `${at}[${index}]`)).join(',')}]`;
  if (value && typeof value === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(value))) {
    return `{${Object.keys(value).sort().map(key => `${canonicalize(key, at)}:${canonicalize(value[key], `${at}.${key}`)}`).join(',')}}`;
  }
  throw new Error(`${at} is not JSON data.`);
}

/** The one text form a signed file is written in. */
export const fileText = value => `${JSON.stringify(value, null, 2)}\n`;

/** The first key that one object in this JSON text holds twice, if any. A parser
 * keeps the last value, while a person reading the file can see the first. */
export function repeatedKey(text) {
  const open = [];
  for (const { 0: token, 1: colon } of text.matchAll(/"(?:[^"\\]|\\.)*"(\s*:)?|[{}[\]]/g)) {
    if ('{['.includes(token)) open.push(new Set());
    else if ('}]'.includes(token)) open.pop();
    else if (colon) { const key = JSON.parse(token.slice(0, -colon.length)); if (open.at(-1).has(key)) return key; open.at(-1).add(key); }
  }
  return null;
}

/** Parse a signed file. Its text must be the form fileText() writes, so a changed
 * space, escape or number spelling is reported even where the data is the same.
 * The order of the names in an object is not covered: RFC 8785 sorts them, and
 * the same names and values in another order are the same data. With
 * allowReformatting the spacing between tokens may also differ. Repeated keys and
 * alternative spellings still fail, because a reader and a parser can disagree
 * about what they mean. */
export function parseSignedText(text, { allowReformatting = false } = {}) {
  const value = JSON.parse(text);
  if (text === fileText(value)) return value;
  if (!allowReformatting) throw new Error('The file text differs from the form it was signed in. If a tool only changed the spacing, run again with --allow-reformatting.');
  const compact = text.replace(/("(?:[^"\\]|\\.)*")|\s+/g, (_, string) => string ?? '');
  if (compact !== JSON.stringify(value)) throw new Error('The file has a repeated key, an unusual escape or an unusual number, so its meaning is not certain.');
  return value;
}
