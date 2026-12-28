import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { loadInput } from '../src/input.mjs';
import { inferDocumentIntent, toProfessionalDocument, validateProfessionalDocument } from '../src/professional-model.mjs';
import { renderProfessional } from '../src/professional-render.mjs';

test('professional router respects explicit legal choice and uses conservative legal structures', () => {
  const document = validateProfessionalDocument({
    schemaVersion: 2, kind: 'document', metadata: { title: 'Synthetic mutual agreement' }, intent: { family: 'legal' },
    sections: [{ title: 'Terms', blocks: [
      { type: 'definition-list', items: [{ term: 'Example', definition: 'Synthetic test term.' }] },
      { type: 'clause', label: '1.', title: 'Purpose', text: 'A supplied sentence with a [local cross-reference](#section-1).' },
      { type: 'signature', parties: [{ name: 'Example party', role: 'Authorized signatory' }] }
    ] }]
  });
  assert.equal(document.intent.family, 'legal');
  assert.equal(document.sections[0].blocks[1].label, '1.');
  assert.equal(inferDocumentIntent({ metadata: { title: 'Executive decision memo' } }).intent.family, 'memo');
  assert.equal(inferDocumentIntent({ metadata: { title: 'Business plan', subject: 'Commercial terms' }, sections: [{ title: 'Commercial terms', blocks: [] }] }).intent.family, 'business-plan');
  assert.equal(inferDocumentIntent({ metadata: { title: 'Research report on contract workflows' }, sections: [{ title: 'Method', blocks: [] }] }).intent.family, 'report');
  assert.throws(() => validateProfessionalDocument({ ...document, sections: [{ ...document.sections[0], blocks: [{ type: 'paragraph', text: '<a href="#missing">Bad</a>' }] }] }), /Local link target/);
});

test('schema one content can move to the professional model without losing its blocks', () => {
  const professional = toProfessionalDocument({ schemaVersion: 1, metadata: { title: 'Business plan' }, sections: [{ title: 'Market', blocks: [{ type: 'paragraph', text: 'A supplied fact.' }, { type: 'table', headers: ['Metric'], rows: [['42']] }] }] });
  assert.equal(professional.schemaVersion, 2);
  assert.equal(professional.sections[0].blocks.length, 2);
  assert.equal(professional.intent.family, 'business-plan');
});

test('professional validation sanitizes rich fields and rejects presentation fields it cannot render', () => {
  const input = { schemaVersion: 2, kind: 'document', metadata: { title: 'Safe' }, sections: [{ title: 'One', blocks: [{ type: 'table', headers: ['Amount'], rows: [['42']], widths: [2], columnTypes: ['currency'], note: '<script>x</script>Visible' }, { type: 'cards', items: [{ title: 'A', html: '<img src=x onerror=alert(1)>Safe' }, { title: 'B', text: 'Safe' }] }] }], sources: [{ title: 'Source', description: '<script>x</script>Source note' }] };
  const validated = validateProfessionalDocument(input);
  assert.equal(validated.sections[0].blocks[0].note, 'Visible');
  assert.equal(validated.sources[0].description, 'Source note');
  assert.doesNotMatch(validated.sections[0].blocks[1].items[0].html, /onerror|img/);
  assert.throws(() => validateProfessionalDocument({ ...input, metadata: { title: 'Safe', coverImage: 'assets/bg1.png' } }), /coverImage/);
  assert.throws(() => validateProfessionalDocument({ ...input, sections: [{ ...input.sections[0], headerImage: 'assets/bg1.png' }] }), /headerImage/);
});

test('professional source conversion does not invent a legal date or version', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'rovn-legal-source-'));
  try {
    const input = path.join(directory, 'agreement.md');
    await fs.writeFile(input, '# Mutual agreement\n\n## Terms\n\nSupplied terms only.');
    const source = await loadInput(input, { defaultMetadata: false });
    const document = toProfessionalDocument(source, { intent: { family: 'legal' } });
    assert.equal(document.metadata.date, undefined); assert.equal(document.metadata.version, undefined);
  } finally { await fs.rm(directory, { recursive: true, force: true }); }
});

test('legal renderer produces editable semantic HTML and a real PDF', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'rovn-professional-'));
  try {
    const document = validateProfessionalDocument({ schemaVersion: 2, kind: 'document', metadata: { title: 'Synthetic agreement' }, intent: { family: 'legal' }, sections: [{ title: 'Terms', blocks: [{ type: 'clause', label: '1.', title: 'Scope', text: 'Exact supplied wording.' }, { type: 'signature', parties: [{ name: 'Example' }] }] }] });
    const out = path.join(directory, 'agreement.pdf'); const result = await renderProfessional(document, { out });
    assert.ok(result.pageCount >= 1);
    assert.equal((await fs.readFile(out)).subarray(0, 5).toString(), '%PDF-');
    const html = await fs.readFile(out.replace('.pdf', '.html'), 'utf8');
    assert.match(html, /family-legal/); assert.match(html, /class="clause"/); assert.match(html, /Exact supplied wording/);
  } finally { await fs.rm(directory, { recursive: true, force: true }); }
});

test('proposal export preserves callout and numbered card content including notes', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'rovn-proposal-content-'));
  try {
    const document = validateProfessionalDocument({
      schemaVersion: 2, kind: 'document', metadata: { title: 'Synthetic client proposal' },
      intent: { family: 'proposal' }, sections: [{ title: 'Business case', blocks: [
        { type: 'callout', title: 'Explicit assumptions', text: 'A supplied limitation with a unique sentence.', note: 'Callout source note survives.' },
        { type: 'cards', items: [
          { title: 'First outcome', text: 'Collect the supplied evidence.' },
          { title: 'Second outcome', text: 'Keep the human approval.' }
        ], note: 'Card source note survives.' }
      ] }]
    });
    const out = path.join(directory, 'proposal.pdf');
    const result = await renderProfessional(document, { out });
    assert.deepEqual(result.issues, []);
    assert.equal(result.pageCount, 1);
    const sourceFiles = ['src/professional-browser.mjs', 'src/professional-model.mjs', 'src/tokens.css', 'src/professional.css', 'src/professional-render.mjs', 'src/runtime.mjs', 'src/fonts.mjs', 'src/status.mjs', 'assets/brand/rovn-lockup.svg', 'assets/fonts/allo/AlloVariableFriendly.woff2', 'assets/fonts/allo/Allo-Oblique.woff2', 'assets/fonts/allo/Allo-MediumOblique.woff2', 'assets/fonts/allo/Allo-SemiBoldOblique.woff2', 'assets/fonts/allo/Allo-BoldOblique.woff2', 'assets/fonts/Crimson_Pro/CrimsonPro-VariableFont_wght.ttf', 'assets/fonts/Crimson_Pro/CrimsonPro-Italic-VariableFont_wght.ttf', 'assets/fonts/fragment-mono/FragmentMono-Regular.woff2', 'assets/fonts/fragment-mono/FragmentMono-Italic.woff2', 'src/proposal.css'];
    const sourceBytes = await Promise.all(sourceFiles.map(file => fs.readFile(new URL(`../${file}`, import.meta.url))));
    assert.equal(result.professionalRendererHash, createHash('sha256').update(Buffer.concat(sourceBytes)).digest('hex'), 'provenance covers renderer, proposal CSS, exact logo and embedded font bytes');
    const html = await fs.readFile(out.replace('.pdf', '.html'), 'utf8');
    for (const phrase of ['Explicit assumptions', 'A supplied limitation with a unique sentence.', 'Callout source note survives.', 'First outcome', 'Second outcome', 'Card source note survives.']) assert.ok(html.includes(phrase), phrase);
    assert.match(html, /name="viewport"/);
    assert.equal((await fs.readFile(out)).subarray(0, 5).toString(), '%PDF-');
  } finally { await fs.rm(directory, { recursive: true, force: true }); }
});

test('ampersands, comparisons and code generics pass the content check in rich and literal fields', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'rovn-entities-'));
  try {
    const literal = 'R&D <b>stays</b> literal, 3 < 5';
    const document = validateProfessionalDocument({ schemaVersion: 2, kind: 'document', metadata: { title: 'Synthetic R&D terms' }, intent: { family: 'report' }, sections: [{ title: 'Research & development', blocks: [
      { type: 'heading', text: literal }, { type: 'paragraph', text: 'Research & development when 3 < 5 > 1.' }, { type: 'code', text: 'const a: Array<string> = b && c;' },
      { type: 'callout', title: literal, text: 'A & B' }, { type: 'cards', items: [{ title: literal, text: 'A & B' }, { title: 'Two', text: 'C' }] },
      { type: 'key-values', items: [{ label: literal, value: '< 5%' }] }, { type: 'definition-list', items: [{ term: literal, definition: 'A & B' }] },
      { type: 'clause', label: '1.', title: literal, text: 'A & B' }, { type: 'table', headers: ['A & B'], rows: [['3 &lt; 5']] },
    ] }] });
    const out = path.join(directory, 'entities.pdf');
    assert.deepEqual((await renderProfessional(document, { out })).issues, []);
    const html = await fs.readFile(out.replace('.pdf', '.html'), 'utf8');
    assert.ok(html.includes('Array&lt;string&gt; = b &amp;&amp; c;')); assert.ok(!html.includes('<b>stays</b>'));
    const dropped = structuredClone(document); dropped.sections[0].blocks = [{ type: 'paragraph', text: 'Body', title: 'A field paragraphs do not print' }];
    await assert.rejects(renderProfessional(dropped, { out }), /Content changed or missing/);
  } finally { await fs.rm(directory, { recursive: true, force: true }); }
});
