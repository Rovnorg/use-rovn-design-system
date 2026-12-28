/** Ed25519 receipts for structured documents.
 *
 * The payload is every member of the document except `receipt`. The signature
 * covers 64 bytes: SHA-256 of the canonical receipt options, then SHA-256 of the
 * canonical payload. `bundleSha256` is SHA-256 of those same 64 bytes. This is the
 * hashing order of the W3C eddsa-jcs-2022 suite. A receipt shows that the data
 * file is unchanged since a key holder signed it. It does not show that the facts
 * are true, and it does not cover a printed page or a PDF. */
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash, createPrivateKey, createPublicKey, sign, verify } from 'node:crypto';
import { canonicalize, parseSignedText } from './canonical-json.mjs';
import { root } from './runtime.mjs';

const sha256 = data => createHash('sha256').update(data).digest();
const method = { version: 1, canonicalization: 'RFC 8785', digest: 'SHA-256', algorithm: 'Ed25519' };
const fields = [...Object.keys(method), 'keyId', 'signedAt', 'payloadSha256', 'bundleSha256', 'signature'];

/** Everyone can rebuild this key from the phrase below. That is the point: tests
 * and samples are reproducible, and nothing signed with it can be mistaken for
 * evidence about a real person. signDocument() refuses it for any document that
 * is not marked synthetic. */
export const syntheticSeedPhrase = 'SYNTHETIC TEST KEY 1, use-rovn-design-system. Public phrase. Never sign a real document with this key.';
const keyFromSeed = seed => createPrivateKey({ key: Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), seed]), format: 'der', type: 'pkcs8' });
export const syntheticPrivateKey = () => keyFromSeed(sha256(syntheticSeedPhrase));

/** The 32 raw public key bytes as unpadded base64url. */
export const publicKeyText = key => createPublicKey(key).export({ format: 'jwk' }).x;
export const fingerprint = publicKey => sha256(Buffer.from(publicKey, 'base64url')).toString('hex').slice(0, 16);
export function describeKey(privateKey, name) {
  const publicKey = publicKeyText(privateKey);
  const synthetic = publicKey === publicKeyText(syntheticPrivateKey());
  return { keyId: `${synthetic ? 'SYNTHETIC-TEST-KEY-1' : name}:${fingerprint(publicKey)}`, algorithm: 'Ed25519', publicKey, synthetic };
}

/** Text from a file, fit for a terminal: it cannot start a line or hide one. */
export const oneLine = text => String(text).replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '?');
function decode(text, bytes, label) {
  const data = Buffer.from(String(text), 'base64url');
  // A second spelling of the same bytes would let a character change unnoticed.
  if (data.length !== bytes || data.toString('base64url') !== text) throw new Error(`The ${label} is not ${bytes} bytes of unpadded base64url.`);
  return data;
}

export function receiptHashes(document, { keyId, signedAt }) {
  const { receipt, ...payload } = document;
  const payloadDigest = sha256(canonicalize(payload));
  const signedBytes = Buffer.concat([sha256(canonicalize({ ...method, keyId, signedAt })), payloadDigest]);
  return { signedBytes, payloadSha256: payloadDigest.toString('hex'), bundleSha256: sha256(signedBytes).toString('hex') };
}

export function signDocument(document, { privateKey, keyName = 'KEY', signedAt }) {
  const key = describeKey(privateKey, keyName);
  if (key.synthetic && document.synthetic !== true) throw new Error('The synthetic test key signs only documents marked "synthetic": true.');
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(signedAt ?? '')) throw new Error('signedAt must be a UTC time such as 2026-12-14T22:45:00Z.');
  const { signedBytes, payloadSha256, bundleSha256 } = receiptHashes(document, { keyId: key.keyId, signedAt });
  const { receipt, ...payload } = document;
  return { ...payload, receipt: { ...method, keyId: key.keyId, signedAt, payloadSha256, bundleSha256, signature: sign(null, signedBytes, privateKey).toString('base64url') } };
}

/** Public keys this checkout trusts, plus any the caller names. A key that comes
 * only from the receipt itself would prove nothing, so none is read from there. */
export async function loadTrustedKeys(extraFiles = []) {
  const dir = path.join(root, 'keys');
  const files = [...(await fs.readdir(dir)).filter(file => file.endsWith('.json')).map(file => path.join(dir, file)), ...extraFiles];
  return Promise.all(files.map(async file => {
    const key = JSON.parse(await fs.readFile(file, 'utf8'));
    decode(key.publicKey, 32, `public key in ${path.basename(file)}`);
    if (key.algorithm !== 'Ed25519' || !String(key.keyId).endsWith(`:${fingerprint(key.publicKey)}`)) throw new Error(`${path.basename(file)} is not an Ed25519 key whose ID ends with its own fingerprint.`);
    return key;
  }));
}

/** Check the bytes of a signed file. Throws with the reason, else returns the
 * document and its receipt. */
export function verifyFile(bytes, trustedKeys, { allowReformatting = false } = {}) {
  // A plain decode would swallow broken UTF-8 and a leading byte order mark.
  const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  const document = parseSignedText(text, { allowReformatting });
  return { document, receipt: verifyReceipt(document, trustedKeys) };
}

/** Throws with the reason when the document and its receipt disagree. */
export function verifyReceipt(document, trustedKeys) {
  const receipt = document?.receipt;
  if (!receipt || typeof receipt !== 'object') throw new Error('The document has no receipt.');
  if (Object.keys(receipt).sort().join() !== [...fields].sort().join()) throw new Error(`A receipt has exactly these fields: ${fields.join(', ')}.`);
  for (const [name, value] of Object.entries(method)) if (receipt[name] !== value) throw new Error(`Unsupported receipt ${name}: ${oneLine(receipt[name])}.`);
  const hashes = receiptHashes(document, receipt);
  if (hashes.payloadSha256 !== receipt.payloadSha256) throw new Error(`The document does not match its receipt. Its payload hash is ${hashes.payloadSha256}, and the receipt says ${oneLine(receipt.payloadSha256)}.`);
  if (hashes.bundleSha256 !== receipt.bundleSha256) throw new Error('The receipt itself was changed: its bundle hash does not match its fields.');
  const key = trustedKeys.find(candidate => candidate.keyId === receipt.keyId);
  if (!key) throw new Error(`No trusted public key named ${oneLine(receipt.keyId)}. Get the key from its owner and name the file with --key.`);
  if (publicKeyText(syntheticPrivateKey()) === key.publicKey && document.synthetic !== true) throw new Error('The synthetic test key cannot vouch for a document that is not marked synthetic.');
  const publicKey = createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: key.publicKey }, format: 'jwk' });
  if (!verify(null, hashes.signedBytes, publicKey, decode(receipt.signature, 64, 'signature'))) throw new Error('The signature does not match the document and the named key.');
  return { keyId: receipt.keyId, signedAt: receipt.signedAt, payloadSha256: receipt.payloadSha256, bundleSha256: receipt.bundleSha256, synthetic: document.synthetic === true };
}
