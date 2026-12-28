#!/usr/bin/env node
/** Check a signed record against its receipt. Exit code 0 means that every name
 * and value in the file is what the key holder signed, and that the file is a
 * valid record. Anything else is 1. It does not mean that a fact is true. A
 * synthetic sample also exits 0 and says so on the first line, because anyone can
 * rebuild the public test key. */
import fs from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { loadTrustedKeys, oneLine, verifyFile } from '../src/receipt.mjs';
import { validateStructured } from '../src/structured/index.mjs';

try {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { key: { type: 'string', multiple: true }, 'allow-reformatting': { type: 'boolean' } } });
  if (positionals.length !== 1) throw new Error('Usage: node scripts/verify-receipt.mjs DOCUMENT.json [--key PUBLIC-KEY.json] [--allow-reformatting]');
  const { document, receipt } = verifyFile(await fs.readFile(positionals[0]), await loadTrustedKeys(values.key), { allowReformatting: values['allow-reformatting'] });
  validateStructured(document);
  const rows = [['Document', document.documentId], ['Payload SHA-256', receipt.payloadSha256], ['Receipt SHA-256', receipt.bundleSha256], ['Public key ID', receipt.keyId], ['Signed', receipt.signedAt]];
  console.log(`Unchanged since it was signed.${receipt.synthetic ? ' SYNTHETIC SAMPLE.' : ''}\n${rows.map(([name, value]) => `${name.padEnd(15)} ${oneLine(value)}`).join('\n')}`);
  console.log(receipt.synthetic ? 'Synthetic sample. It describes no real person or facility, and anyone can sign with its key.' : 'This shows the file is unchanged. It does not show that a fact in it is true.');
} catch (error) { console.error(`NOT VERIFIED. ${error.message.split('\n').map(oneLine).join('\n')}`); process.exitCode = 1; }
