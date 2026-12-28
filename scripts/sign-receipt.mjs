#!/usr/bin/env node
/** Write a signed copy of a structured document. The private key is read from a
 * file you name and is never written anywhere. */
import fs from 'node:fs/promises';
import path from 'node:path';
import { createPrivateKey } from 'node:crypto';
import { parseArgs } from 'node:util';
import { describeKey, signDocument, syntheticPrivateKey } from '../src/receipt.mjs';
import { fileText } from '../src/canonical-json.mjs';
import { validateStructured } from '../src/structured/index.mjs';

const usage = 'Usage: node scripts/sign-receipt.mjs INPUT.json --out OUTPUT.json [--signed-at 2026-12-14T22:45:00Z] (--synthetic-test-key | --private-key KEY.pem --key-name NAME [--public-key-out KEY.json])';
try {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { out: { type: 'string' }, 'signed-at': { type: 'string' }, 'synthetic-test-key': { type: 'boolean' }, 'private-key': { type: 'string' }, 'key-name': { type: 'string' }, 'public-key-out': { type: 'string' } } });
  if (positionals.length !== 1 || !values.out || !values['synthetic-test-key'] === !values['private-key'] || (values['private-key'] && !/^[A-Za-z0-9-]{3,40}$/.test(values['key-name'] ?? ''))) throw new Error(usage);
  const document = validateStructured(JSON.parse(await fs.readFile(positionals[0], 'utf8')));
  const privateKey = values['private-key'] ? createPrivateKey(await fs.readFile(values['private-key'])) : syntheticPrivateKey();
  if (privateKey.asymmetricKeyType !== 'ed25519') throw new Error('The private key must be Ed25519.');
  const signed = signDocument(document, { privateKey, keyName: values['key-name'], signedAt: values['signed-at'] ?? new Date().toISOString().replace(/\.\d+Z$/, 'Z') });
  await fs.mkdir(path.dirname(path.resolve(values.out)), { recursive: true });
  await fs.writeFile(values.out, fileText(signed));
  if (values['public-key-out']) { const { keyId, algorithm, publicKey } = describeKey(privateKey, values['key-name']); await fs.writeFile(values['public-key-out'], fileText({ keyId, algorithm, publicKey })); }
  console.log(JSON.stringify({ signed: path.resolve(values.out), keyId: signed.receipt.keyId, payloadSha256: signed.receipt.payloadSha256 }, null, 2));
} catch (error) { console.error(error.message); process.exitCode = 1; }
