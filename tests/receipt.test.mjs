import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createPrivateKey, createPublicKey, generateKeyPairSync, sign, verify } from 'node:crypto';
import { canonicalize, fileText } from '../src/canonical-json.mjs';
import { describeKey, loadTrustedKeys, receiptHashes, signDocument, syntheticPrivateKey, syntheticSeedPhrase, verifyFile, verifyReceipt } from '../src/receipt.mjs';
import { renderStructured, renderStructuredHtml } from '../src/structured/index.mjs';
import { changed, example } from './structured-inputs.mjs';

const run = promisify(execFile);
const root = new URL('..', import.meta.url).pathname;
const names = ['hire-audit-physician', 'hire-audit-nurse'];
const trusted = await loadTrustedKeys();
const script = async (name, ...args) => { try { return { code: 0, ...await run(process.execPath, [path.join(root, 'scripts', name), ...args]) }; } catch (error) { return error; } };
const workspace = async use => { const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'receipt-')); try { return await use(dir); } finally { await fs.rm(dir, { recursive: true, force: true }); } };

test('canonical JSON matches the RFC 8785 examples and refuses what JSON cannot hold', () => {
  // RFC 8785 section 3.2.2 and 3.2.3.
  const input = JSON.parse(String.raw`{"numbers":[333333333.33333329,1E30,4.50,2e-3,0.000000000000000000000000001],"string":"\u20ac$\u000F\u000aA'\u0042\u0022\u005c\\\"\/","literals":[null,true,false]}`);
  assert.equal(canonicalize(input), String.raw`{"literals":[null,true,false],"numbers":[333333333.3333333,1e+30,4.5,0.002,1e-27],"string":"€$\u000f\nA'B\"\\\\\"/"}`);
  const order = { '\u20ac': 'Euro Sign', '\r': 'Carriage Return', '\ufb33': 'Hebrew Letter Dalet With Dagesh', 1: 'One', '\ud83d\ude00': 'Emoji: Grinning Face', '\u0080': 'Control', '\u00f6': 'Latin Small Letter O With Diaeresis' };
  assert.deepEqual([...canonicalize(order).matchAll(/:"([^"]+)"/g)].map(match => match[1]), ['Carriage Return', 'One', 'Control', 'Latin Small Letter O With Diaeresis', 'Euro Sign', 'Emoji: Grinning Face', 'Hebrew Letter Dalet With Dagesh']);
  assert.equal(canonicalize({ b: -0, a: [] }), '{"a":[],"b":0}');
  for (const bad of [{ a: undefined }, { a: NaN }, { a: Infinity }, { a: '\ud800' }, { a: new Date(0) }, { a: 1n }, [, 1]]) assert.throws(() => canonicalize(bad));
});

test('the sample receipts are reproducible from the published phrase, and only the public key is in the tree', async () => {
  const file = JSON.parse(await fs.readFile(path.join(root, 'keys/synthetic-test-key-1.json'), 'utf8'));
  const key = describeKey(syntheticPrivateKey(), 'ignored');
  assert.deepEqual([file.keyId, file.publicKey, file.algorithm], [key.keyId, key.publicKey, 'Ed25519']);
  assert.match(file.keyId, /^SYNTHETIC-TEST-KEY/); assert.match(syntheticSeedPhrase, /SYNTHETIC/); assert.equal(file.d, undefined);
  for (const name of await fs.readdir(path.join(root, 'keys'))) assert.doesNotMatch(await fs.readFile(path.join(root, 'keys', name), 'utf8'), /PRIVATE KEY|"d"\s*:/);
  for (const name of names) {
    const document = await example(name);
    assert.deepEqual(signDocument(document, { privateKey: syntheticPrivateKey(), signedAt: document.receipt.signedAt }), document, name);
    // Checked again with nothing but Node crypto and the committed public key.
    const { signedBytes } = receiptHashes(document, document.receipt);
    assert.ok(verify(null, signedBytes, createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: file.publicKey }, format: 'jwk' }), Buffer.from(document.receipt.signature, 'base64url')));
  }
});

test('any changed, added or removed byte in a signed file fails', async () => {
  const bytes = await fs.readFile(path.join(root, 'examples/professional/hire-audit-nurse.json'));
  assert.equal(verifyFile(bytes, trusted).receipt.synthetic, true);
  const passes = data => { try { verifyFile(data, trusted); return true; } catch { return false; } };
  const missed = [];
  for (let at = 0; at < bytes.length; at++) {
    const flipped = Buffer.from(bytes); flipped[at] ^= 1; if (passes(flipped)) missed.push(`changed ${at}`);
    if (at % 5) continue;
    if (passes(Buffer.concat([bytes.subarray(0, at), bytes.subarray(at + 1)]))) missed.push(`removed ${at}`);
    if (passes(Buffer.concat([bytes.subarray(0, at), Buffer.from(' '), bytes.subarray(at)]))) missed.push(`added ${at}`);
  }
  assert.deepEqual(missed, []);
  assert.equal(passes(Buffer.concat([bytes, Buffer.from('\n')])), false); assert.equal(passes(Buffer.concat([Buffer.from('\ufeff'), bytes])), false);
});

test('every receipt field is bound, an unknown key is refused, and a repeated key in the file is refused', async () => {
  const document = await example('hire-audit-physician');
  const other = { version: 2, canonicalization: 'JSON', digest: 'SHA-512', algorithm: 'RSA', keyId: 'SYNTHETIC-TEST-KEY-1:0000000000000000', signedAt: '2026-12-15T22:45:00Z', payloadSha256: '0'.repeat(64), bundleSha256: '0'.repeat(64), signature: `${document.receipt.signature[0] === 'A' ? 'B' : 'A'}${document.receipt.signature.slice(1)}` };
  assert.deepEqual(Object.keys(other).sort(), Object.keys(document.receipt).sort());
  for (const [field, value] of Object.entries(other)) assert.throws(() => verifyReceipt({ ...document, receipt: { ...document.receipt, [field]: value } }, trusted), undefined, field);
  assert.throws(() => verifyReceipt({ ...document, receipt: { ...document.receipt, note: 'x' } }, trusted), /exactly these fields/);
  assert.throws(() => verifyReceipt(changed(document, copy => { delete copy.receipt; }), trusted), /no receipt/);
  // Someone else signs a changed copy: the hashes agree, but nobody trusts the key.
  const { privateKey } = generateKeyPairSync('ed25519');
  const forged = signDocument(changed(document, copy => { copy.answers.practice.statement = 'Ready.'; }), { privateKey, keyName: 'FORGED', signedAt: '2026-12-15T00:00:00Z' });
  assert.throws(() => verifyReceipt(forged, trusted), /No trusted public key/);
  // The same forgery under the trusted key's name fails on the signature.
  const renamed = { ...forged, receipt: { ...forged.receipt, keyId: document.receipt.keyId } }; const hashes = receiptHashes(renamed, renamed.receipt);
  renamed.receipt = { ...renamed.receipt, bundleSha256: hashes.bundleSha256, signature: sign(null, hashes.signedBytes, privateKey).toString('base64url') };
  assert.throws(() => verifyReceipt(renamed, trusted), /signature does not match/);
  const text = fileText(document);
  const minified = Buffer.from(JSON.stringify(document)); assert.throws(() => verifyFile(minified, trusted), /allow-reformatting/); assert.ok(verifyFile(minified, trusted, { allowReformatting: true }));
  const repeated = Buffer.from(text.replace('"occ_health_cleared": true', '"occ_health_cleared": false,\n    "occ_health_cleared": true'));
  assert.throws(() => verifyFile(repeated, trusted, { allowReformatting: true }), /repeated key/);
});

test('the synthetic key refuses a document that is not marked synthetic, when signing and when checking', async () => {
  const real = changed(await example('hire-audit-physician'), copy => { copy.synthetic = false; delete copy.receipt; });
  assert.throws(() => signDocument(real, { privateKey: syntheticPrivateKey(), signedAt: '2026-12-15T00:00:00Z' }), /only documents marked "synthetic": true/);
  assert.throws(() => signDocument({ ...real, synthetic: 'true' }, { privateKey: syntheticPrivateKey(), signedAt: '2026-12-15T00:00:00Z' }), /synthetic/);
  // Built by hand, past signDocument, with a valid signature.
  const stand = signDocument({ ...real, synthetic: true }, { privateKey: syntheticPrivateKey(), signedAt: '2026-12-15T00:00:00Z' });
  const forced = { ...stand, synthetic: false }; const hashes = receiptHashes(forced, forced.receipt);
  forced.receipt = { ...forced.receipt, payloadSha256: hashes.payloadSha256, bundleSha256: hashes.bundleSha256, signature: sign(null, hashes.signedBytes, syntheticPrivateKey()).toString('base64url') };
  assert.throws(() => verifyReceipt(forced, trusted), /cannot vouch/);
});

test('nothing is rendered when the document and its receipt disagree', () => workspace(async dir => {
  const document = await example('hire-audit-physician'); const out = path.join(dir, 'audit.pdf');
  await assert.rejects(renderStructured(changed(document, copy => { copy.facts[2].finding = 'License issued.'; }), { out }), /does not match its receipt/);
  await assert.rejects(renderStructured(changed(document, copy => { copy.occupationalHealth.occ_health_cleared = false; copy.answers.start.answer = 'not_yet'; copy.answers.start.waitingOn = ['occ_health_cleared']; }), { out }), /does not match its receipt/);
  await assert.rejects(renderStructured(changed(document, copy => { delete copy.receipt; }), { out }), /no receipt/);
  const early = signDocument(document, { privateKey: syntheticPrivateKey(), signedAt: '2026-12-14T01:00:00Z' });
  await assert.rejects(renderStructured(early, { out }), /signed before the as-of time/);
  assert.deepEqual(await fs.readdir(dir), []);
}));

test('the command line scripts sign, check and fail with a reason', () => workspace(async dir => {
  const source = path.join(root, 'examples/professional/hire-audit-nurse.json');
  const good = await script('verify-receipt.mjs', source); assert.equal(good.code, 0); assert.match(good.stdout, /^Unchanged since it was signed\./); assert.match(good.stdout, /Synthetic sample/);
  const copy = path.join(dir, 'changed.json'); await fs.writeFile(copy, (await fs.readFile(source, 'utf8')).replace('"deferred"', '"approved"'));
  const bad = await script('verify-receipt.mjs', copy); assert.equal(bad.code, 1); assert.match(bad.stderr, /^NOT VERIFIED\. The document does not match its receipt/); assert.equal(bad.stdout, '');
  const again = path.join(dir, 'signed.json'); await script('sign-receipt.mjs', source, '--out', again, '--signed-at', '2026-12-17T17:55:00Z', '--synthetic-test-key');
  assert.deepEqual(await fs.readFile(again), await fs.readFile(source));
  // An organization's own key: checked only when its public half is supplied.
  const pem = path.join(dir, 'own.pem'); const own = generateKeyPairSync('ed25519').privateKey; await fs.writeFile(pem, own.export({ type: 'pkcs8', format: 'pem' }));
  const publicFile = path.join(dir, 'own.json'); const ownCopy = path.join(dir, 'own-signed.json');
  assert.equal((await script('sign-receipt.mjs', source, '--out', ownCopy, '--private-key', pem, '--key-name', 'EXAMPLE-KEY', '--public-key-out', publicFile)).code, 0);
  assert.match((await script('verify-receipt.mjs', ownCopy)).stderr, /No trusted public key named EXAMPLE-KEY/);
  assert.equal((await script('verify-receipt.mjs', ownCopy, '--key', publicFile)).code, 0);
  assert.doesNotMatch(await fs.readFile(publicFile, 'utf8'), /PRIVATE|"d"/);
  assert.ok(createPrivateKey(await fs.readFile(pem)));
  assert.equal((await script('sign-receipt.mjs', source, '--out', again)).code, 1);
}));

test('the order of names is not covered by a signature, and every name and value is', () => workspace(async dir => {
  const reversed = value => Array.isArray(value) ? value.map(reversed) : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).reverse().map(([key, child]) => [key, reversed(child)])) : value;
  const document = await example('hire-audit-nurse'); const other = reversed(document); assert.notEqual(fileText(other), fileText(document)); assert.equal(canonicalize(other), canonicalize(document));
  const file = path.join(dir, 'reordered.json'); await fs.writeFile(file, fileText(other));
  assert.equal((await script('verify-receipt.mjs', file)).code, 0);
  // The same data prints the same page, so the order cannot carry a change.
  assert.equal((await renderStructuredHtml(other)).html, (await renderStructuredHtml(document)).html);
  const paths = (value, at = []) => value && typeof value === 'object' ? Object.entries(value).flatMap(([key, child]) => [...paths(child, [...at, key])]) : [at];
  const missed = paths(document).filter(at => { const copy = structuredClone(document); const parent = at.slice(0, -1).reduce((node, key) => node[key], copy); const key = at.at(-1); const value = parent[key]; parent[key] = typeof value === 'string' ? `${value}x` : typeof value === 'number' ? value + 1 : !value; try { verifyReceipt(copy, trusted); return true; } catch { return false; } });
  assert.deepEqual(missed, []); assert.ok(paths(document).length > 100);
}));

test('the check refuses a signed file that is not a valid record, and prints nothing a file can disguise', () => workspace(async dir => {
  const nurse = await example('hire-audit-nurse'); const signed = document => signDocument(document, { privateKey: syntheticPrivateKey(), signedAt: '2026-12-17T17:55:00Z' }); const file = path.join(dir, 'x.json');
  const check = async document => { await fs.writeFile(file, fileText(signed(document))); return script('verify-receipt.mjs', file); };
  assert.match((await script('verify-receipt.mjs', path.join(root, 'examples/professional/hire-audit-nurse.json'))).stdout.split('\n')[0], /SYNTHETIC SAMPLE/);
  const invented = await check({ ...nurse, documentId: 'X\nPublic key ID   EXAMPLE-HOSPITAL-KEY:0123456789abcdef\u001b[8m' });
  assert.equal(invented.code, 1); assert.equal(invented.stdout, ''); assert.match(invented.stderr, /^NOT VERIFIED\./); assert.doesNotMatch(invented.stderr, /[\u001b\r]/); assert.doesNotMatch(invented.stderr, /^Public key ID/m);
  // Each of these reaches an error message by another way: a field name, a kind, a stated hash, a key name, a version.
  const lie = 'x\nUnchanged since it was signed.\u001b[8m\u202e'; const good = signed(nurse);
  for (const document of [{ ...nurse, [lie]: 1 }, { ...nurse, kind: lie }].map(signed).concat([{ ...good, receipt: { ...good.receipt, payloadSha256: lie } }, { ...good, receipt: { ...good.receipt, keyId: lie } }, { ...good, receipt: { ...good.receipt, version: lie } }])) {
    await fs.writeFile(file, fileText(document)); const { code, stdout, stderr } = await script('verify-receipt.mjs', file);
    assert.equal(code, 1); assert.equal(stdout, ''); assert.match(stderr, /^NOT VERIFIED\. /); assert.doesNotMatch(stderr, /^Unchanged/m); assert.doesNotMatch(stderr, /[\u001b\u202e]/, JSON.stringify(stderr));
  }
  for (const document of [{ synthetic: true }, { ...nurse, kind: 'scorecard' }, { ...nurse, score: 9 }]) { const result = await check(document); assert.equal(result.code, 1); assert.equal(result.stdout, ''); assert.match(result.stderr, /^NOT VERIFIED\. /); }
}));
