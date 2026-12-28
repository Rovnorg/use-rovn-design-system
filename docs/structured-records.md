# Structured records

Two document families take data instead of prose. The input is one JSON file, the
layout is fixed, and the renderer refuses a record that breaks its rules.

| `kind` | Document | Reader | Schema | Example | Sample |
| --- | --- | --- | --- | --- | --- |
| `hire-audit` | Dated primary-source hire audit: one clinician, one site, one role, one time | Medical staff office, Human Resources, chief nursing or medical officer | [schema](../schemas/hire-audit.schema.json) | [physician](../examples/professional/hire-audit-physician.json), [nurse](../examples/professional/hire-audit-nurse.json) | [physician](../samples/hire-audit-physician.pdf), [nurse](../samples/hire-audit-nurse.pdf) |
| `revalidation-brief` | Hospital executive reality and revalidation brief | CEO, CNO or CFO | [schema](../schemas/revalidation-brief.schema.json) | [brief](../examples/professional/revalidation-brief.json) | [brief](../samples/revalidation-brief.pdf) |

Every person, facility, result and amount in the examples is invented. Issuing
sources such as Nursys and the legal citations are real, but no source was contacted.

```sh
node scripts/render.mjs examples/professional/revalidation-brief.json --out output/brief.pdf --screenshots
node scripts/sign-receipt.mjs audit.json --out output/audit.json --private-key KEY.pem --key-name EXAMPLE-KEY --public-key-out output/key.json
node scripts/verify-receipt.mjs output/audit.json --key output/key.json
node scripts/render.mjs output/audit.json --out output/audit.pdf --receipt-key output/key.json --screenshots
npm run samples
```

Output is tagged US Letter PDF with embedded TrueType fonts, self-contained HTML that also
reads on a phone, a QA record, and page images when asked. There is no Word or Excel
export for these families. The narrative options (`--title`, `--family` and similar)
are refused, because they would change a signed record.

## Rules both families share

- `synthetic` is required. When it is true, every page prints "Synthetic sample", the
  record explains itself in `aboutThisSample`, and every NPI must **fail** its check
  digit. When it is false, every NPI must pass it.
- `asOf` is a time with an offset and an IANA time zone, and the two must agree. The
  time, the document ID and "Page x of y" print on every page. A check or measurement
  dated after it is refused.
- Unknown fields are refused at every level, and so is a file that holds one key twice.
- A long record adds pages. Nothing is cut or allowed to overlap: a page that would do
  so is an error, and no file is left behind. Text prints at 10 pt, tables at 9 pt and
  nothing below 8 pt. In a narrow cell a very long amount is set a little smaller,
  never below 8 pt. On pages after the first, a long name in the top margin is shortened
  with "…"; the full name is on page one.
- Status is a word and a mark in a status colour, never amber. The check mark and green
  mean one thing: a fact was read at its source. A yes or an approval uses `●`.
- A page number printed beside a decision is read from the finished PDF.

### What the text rules catch

These rules read English patterns in every supplied string, including addresses. They
are a backstop. **They do not replace reading the record before it is signed.**

- **Identifiers:** Social Security numbers, dates of birth, medical record numbers and
  "patient" followed by a name. A bare nine digit number is refused.
- **Health detail:** clinical words, such as a titer, vaccine, drug screen or work
  restriction. The names of roles and places, such as "chief of surgery" or "diagnostic
  imaging", pass.
- **Claims:** "Verified by Rōvn" and its variants, an evidence label on a fact that does
  not carry it, a score, a percentage readiness and one answer for all three questions.
- **House copy:** the dashes and words that [the skill](../.agents/skills/use-rovn-design-system/SKILL.md)
  bans, and the brand without its macron. In a person's name, an organization or a
  source title these are reported as warnings and printed as supplied.
- **Characters:** invisible and control characters, and addresses that carry a password.

## Hire audit

**Three answers, no score.** `start`, `practice` and `bill` each have an answer, a
sentence, the facts they rest on and the items they wait on. There is no overall
result and no field for one.

**What holds up an answer is worked out, not typed.** Each fact names the answers it is
needed for in `gates` and says in `outcome` whether it is `clear`. A fact that is not
clear holds up every answer it gates. START is also held up by a background check step
that is missing or out of order, by an open dispute window and by pending occupational
health. An answer that is not `yes` must name everything that holds it up and nothing
else. A `yes` needs all of this:

- it rests on facts that are checked at the source or verified by the organization;
- nothing holds it up;
- every fact it needs was checked within `checkLimit.days` before the as-of time. The
  record states that number and its basis. The renderer supplies no default.

**Evidence.** Each fact carries its source, method, time checked, evidence label and
receipt ID.

| `evidence` | Printed | Needs |
| --- | --- | --- |
| `source_checked` | ✓ Checked at the source | Issuer page, issuer data service or issuer reply, a time and a receipt ID |
| `organization_verified` | ● Verified by the organization | Organization review, a time and a receipt ID |
| `self_reported` | □ Self-reported | The clinician's document or statement |
| `pending` | ○ Pending | A next step with an owner |
| `expired` | ✕ Expired | A `validUntil` date that has passed, and a next step |
| `conflicting` | ≠ Conflicting | A next step |

The renderer checks that the label fits the method, that a fact marked `clear` is
confirmed, and that Rōvn is never named as the source. It cannot tell whether the check
happened. Whoever signs the record answers for that.

**Compacts.** `nlc` and `imlc` are always present. Each one applies, with steps, or is
not applicable, with a reason. A step has an owner, a due date or an explicit null, and
a citation. A step that settles a fact has the same owner and due date as that fact. An
estimate is supplied with its basis, source and source date. Without one the page prints
"No estimate given". The renderer never supplies a typical time, and a sentence that
promises one, such as "usually takes two weeks", is refused.

**Background check.** Conditional offer, disclosure, authorization, report ordered,
pre-adverse action notice and dispute window are each `recorded`, `not_applicable` with
a reason, or `missing` with a next step and an owner. Missing and not applicable print
differently. The dispute window carries its own basis and citation: no number of days
is assumed. START cannot be `yes` while a step is missing or out of order.

The record does not check whether a decline rests on the report, and it does not hold the
final adverse action notice that 15 U.S.C. 1681m(a) requires after one. Keep that notice
with the hiring file.

**Occupational health is one field.** `{ "occ_health_cleared": true }` prints Cleared
and `false` prints Pending. Any other health field is an error. `true` needs a recorded
conditional offer.

**A named person approves.** `approver` is null or a person with a title, authority at
the site, decision, statement, time and `personallyReviewed: true`, which prints "The
approver states that they read this record themselves." When it is null, the page prints
Unsigned and blank lines. The clinician cannot be the approver. The decision cannot
predate the as-of time, and the receipt cannot predate the decision.

A name, title or statement that reads as software, a committee or an office is refused.
The list is a backstop too: a tool with an invented human name passes it. A given name
such as Claude is allowed when a surname follows and nothing calls it AI.

## Receipt

A hire audit is not rendered without a valid receipt.

1. The payload is every member of the document except `receipt`, serialized as
   [RFC 8785](https://www.rfc-editor.org/rfc/rfc8785) canonical JSON.
   `payloadSha256` is its SHA-256.
2. The receipt options are `version`, `canonicalization`, `digest`, `algorithm`,
   `keyId` and `signedAt`, serialized the same way.
3. The Ed25519 signature covers 64 bytes: SHA-256 of the options, then SHA-256 of the
   payload. This is the hashing order of the W3C `eddsa-jcs-2022` suite. The receipt is
   not a W3C Data Integrity proof.
4. `bundleSha256` is SHA-256 of those 64 bytes, and it names the receipt in the printed
   address. `keyId` ends with the first 16 hex characters of the SHA-256 of the raw
   public key.

`scripts/verify-receipt.mjs` exits 0 only when every name and value in the file is what
was signed and the file is a valid record. A changed name, value or space fails, and so
does a repeated key, an unusual escape or an unusual number. One change passes: the
order of the names inside an object, which canonical JSON ignores and which does not
change the printed page. `--allow-reformatting` also accepts different spacing. For a
synthetic sample the first line says SYNTHETIC SAMPLE.

**What it shows.** The data file is unchanged since a key holder signed it. It does not
show that a fact is true, who holds the key, or that a printed page matches the file.
Compare the page with the file, and get the public key from its owner. A key that comes
only with the document proves nothing. `signedAt` is the signer's own clock.

**The test key.** Samples use `SYNTHETIC-TEST-KEY-1`. Its private half is rebuilt from a
public phrase in `src/receipt.mjs`, so tests reproduce every signature and a signature
by it vouches for nothing. Signing and checking both refuse it for a document that is
not marked synthetic. Only the public half is stored, in `keys/`. A real private key
stays outside the repository: the signing script reads it from a file and never copies
it.

**The link and the QR code.** Both hold
`https://verify.rovn.to/v1/public/receipts/` followed by `bundleSha256`.
`receiptLink.status` says what is known about the address:

- `synthetic`: the label reads "Receipt address" and the page says that the address holds
  no live record and will not run a check.
- `not_confirmed`: nobody confirmed the address was live. The page says so.
- `service_answered`: needs `checkedAt`, before the signature, the time someone saw the
  service answer. It does not say that this record opened, because the address exists
  only after signing.
- `rerun_seen`: needs `checkedAt`, before the signature, the time someone saw the service
  repeat the source checks of an earlier receipt.

The label "One click re-run for the medical staff office" prints only with `rerun_seen`.
With every other status it reads "Receipt address". This repository does not run that
service, and the address was not opened while these templates were made.

## Executive brief

Page one holds what needs a decision, what is exposed and what is true, in that order.
Supporting pages follow, with the decisions and the open questions first.

**No number without a basis.** Prose fields refuse a bare number. A sentence refers to a
figure as `{{name}}`, and each figure is one of these:

| Basis | Needs |
| --- | --- |
| Measured | Source and date |
| Modeled | Assumption |
| Unknown | Reason, and a null value |
| Calculated | Nothing: the renderer adds it up from rows in the record |

Dates, form names, legal citations and the IDs of rows that exist are not figures and may
stand in prose. A length of time in words, such as "two weeks", is refused. Any other
number written as a word, such as "forty", is not detected. Every figure on the page
carries a letter that leads to the basis register at the end. Money is in whole dollars.

The number rule does not read these fields, so check them by eye: `rules`, where a legal
rule's own numbers belong beside its citation; the source, assumption or reason inside a
basis; receipts from outside parties; `dueDateSource`; and `aboutThisSample`. Names may
hold digits, such as "Route 9 Clinic", but not an amount or a percentage.

**A blank or TBD date does not establish exemption or compliance.** The page always says
so. Prose that calls an enrollment exempt, compliant or not due is refused. A due date is
`dated`, `tbd` or `blank`. TBD and blank are counted apart from dated rows. A total that
includes an unknown amount prints "At least". Approved enrollments are listed but left
out of exposure. An application that was submitted and whose date has passed is shown
apart from one that was never submitted.

**Two clocks.** Each item has segments that cover every day from start to reading once,
with no gap or overlap. Each day is controllable or an external hold, and a hold needs a
receipt from the outside party. The two must add up to the stated total, or nothing is
rendered.

**Decisions.** Each one has a reason, a recommendation, a consequence, a named owner with
a title, and a date. `atStake` names the figure that the decision turns on, or is null.

## Limits

- US Letter only. The PDF is tagged but was not checked against PDF/UA or PDF/A.
- The renderer checks the shape of a citation, not whether the law still says so. The
  citations in the examples were read on December 25, 2026 from search index copies of
  official pages. The pages themselves were not opened. Some links open the official page
  that holds the text and not the section itself.
- A schema and a signature do not make a record complete, true or lawful to use. Follow
  the organization's own rules for consumer reports, health records and retention.
