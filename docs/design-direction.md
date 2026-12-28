# Rōvn document art direction

Current as of 25 December 2026. The composition direction dates from 3 October 2026;
the type and colour values below replace the ones published then.

The founder rejected both the repetitive amber/paper template and the subsequent
sterile office-style revision. The direction is a recognizable, beautifully
composed Rōvn system: the original brand mark, expressive professional typography,
pure-white reading surfaces, and deliberate amber. This replaces the earlier
instruction to reduce the brand to a tiny amber dash.

## The job of this skill

Choose the strongest professional structure and visual approach for the reader,
occasion and action. Then render, inspect and refine that specific document.
A family classifier is a fallback; it does not research examples or exercise taste.
A successful export does not establish that the selected design is appropriate.

For substantial new work, keep a short design brief beside the source: reader,
occasion, action, format, density, page budget, two relevant reference approaches,
the selected composition and why it fits. Reuse a reviewed brief for revisions.
Research unfamiliar occasions using primary examples and recipient requirements.
Read references in the background; do not repeatedly open the same reference files
or create another gallery when the user requested a finished document.

Choose the reading sequence from the content. Do not manufacture the same cover,
three-card overview, contents page and section outline for every request. Do not
invent company claims, statistics, quotations, approvals or decorative charts.

## The identity

- Use the actual Rōvn lockup in `assets/brand/rovn-lockup.svg`, never a typed
  approximation and never the symbol on an orange square tile. Its paths are
  extracted unchanged from Jerry's original Paper cover. The sculptural R symbol
  carries signature amber while the wordmark remains ink. Keep clear space and
  correct proportions. Legal correspondence uses the ink-only mark.
- Use **Crimson Pro** for expressive display typography and editorial reading,
  **Allo** for body text, procedures, labels and data, and **Fragment Mono** for
  identifiers, hashes, timestamps, code and quiet folios. Font choice follows the
  role; font novelty is not a quality criterion. Do not set every heading in heavy
  sans-serif. Inter remains only in the historical `report-v1` route.
- `src/fonts.mjs` registers the real faces for narrative documents: Crimson Pro 200 to 900 with its true
  italic, Allo 100 to 900 with its Regular, Medium, SemiBold and Bold obliques, and
  Fragment Mono with its italic. `font-synthesis:none` stops faux bold or italics
  from replacing them. Allo's typed-arrow ligature is off, so a supplied `->` stays
  as typed. The signed records use static Allo and Crimson Pro files instead, so their
  PDFs embed TrueType and not Type 3 outlines. The professional PDF embeds fonts; native Office typography requires the
  corresponding fonts on the receiving system.
- Figures in tables and key values are tabular. All three faces contain the ō in
  Rōvn. A character that none of them contains (Chinese or Japanese text, emoji,
  the heavy check mark) is drawn in a system font, and the QA record names that
  font in a warning. Replace the character or accept the substitution knowingly.
- Use scale, proportion and rhythm: roughly 34 to 48pt display, 18 to 26pt editorial
  section headings, 10 to 11pt body, and restrained metadata. Short memo/letter/legal
  work needs a quieter scale. Keep line lengths readable and related items aligned.
  Adjust composition and page flow before considering smaller type.

### Colour

`src/tokens.css` is the only file in the professional route that holds a colour
value. Stylesheets, page footers and the Office exports read its names; a test
rejects a literal colour anywhere else.

| Token | Value | Use |
| --- | --- | --- |
| `--ink` | `#111318` | Text, structure, the ink panel |
| `--secondary` | `#454B57` | Subtitles and supporting text |
| `--muted` | `#606775` | Labels, captions, folios |
| `--surface` | `#FFFFFF` | The page, always |
| `--ground` | `#F3F4F6` | Around a page on screen |
| `--quiet` | `#F8F9FA` | A bounded quiet area on screen |
| `--field` | `#F4F5F7` | Recessed fields, such as a code block |
| `--hairline` | ink at 8 percent | Rules and borders |
| `--amber-text` | `#8C4E0B` | Small amber type on white |
| `--amber` | `#EB9431` | The symbol, strokes, type on ink |
| `--amber-tint` | `#FDF2E4` | One bounded authored callout |
| `--status-checked` | `#11633B` | A fact checked at the source, and nothing else |
| `--status-attested` | ink | Stated by a named organization or person: verified, approved, submitted, cleared, or an answer of yes |
| `--status-reported` | secondary | Self-reported |
| `--status-blocked` | `#A82420` | A stop or an adverse result |
| `--status-attention` | ink | Needs a person |
| `--status-waiting` | secondary | Not started or not returned |
| `--status-conflict` | `#A82420` | Two sources disagree |
| `--status-not-applicable` | muted | Does not apply, with a reason |

- Pure white is the page and reading canvas. No paper texture, cream, ivory, beige,
  sepia, warm gradients or parchment effects. The cool neutrals are for bounded
  components, never for the page.
- Amber is editorial warmth: the symbol, section numerals, selected labels, an
  authored callout. Keep it subordinate to the content; never wash every page or
  table in it. **Amber never reports a clinical, verification or workflow state.**

### Status

Status is always a mark and a word, never colour alone. Author the word inside
`<span data-status="checked">Checked at the source</span>` in any rich text or table
cell; the renderer adds the mark and the status colour in PDF, HTML and Word.
States are `checked` (✓), `attested` (●), `reported` (□), `waiting` (○), `blocked` (✕),
`conflict` (≠), `attention` (!) and `not-applicable` (/). Each mark is different, so a
black and white print keeps the meaning. An unknown state, a missing word, or a status
inside an ink or amber panel is an error.
Write "Checked at the source" only when a live check of that source happened, and
say when. The renderer cannot tell whether it did.

### Emphasis

- An occasional ink panel with white copy and an amber title can create a clear
  focal point. A callout on the amber tint is supported when it earns its place.
  Do not automatically insert either into every document. Avoid decorative boxes,
  excessive rules and repeated section banners.

## Compose for the occasion

| Occasion | Composition | Reader priority |
| --- | --- | --- |
| Decision memo | Split masthead; decision labels beside continuous body | Decision, evidence, consequence, owner |
| Board paper | Restrained title; stable item rail | Recommendation, options, risk, authority |
| Client proposal | Expressive opening; amber section index; open commercial tables | Scope, exclusions, responsibilities, economics |
| Report | Editorial headline; inset reading column; clear evidence hierarchy | Question, method, findings, limits |
| Business plan | Larger opening; numbered chapter hierarchy | Choices, assumptions, execution |
| Pricing sheet | Compact heading; aligned figures; quiet comparison grid | Scope, units, price |
| Case study | Compact editorial story; visible evidence labels | Context, action, observed result |
| SOP | Allo action headings; repeated step gutter | Next action, owner, exception |
| Letter | Discreet letterhead; familiar correspondence structure | Recipient, subject, message |
| Agreement | Ink-only mark; conventional type and exact clauses | Supplied terms and execution structure |
| Hire audit | As-of panel; human approval; three separate answers; open items, then the evidence table | Who decides, and can this person start, practice and be billed for |
| Executive brief | One page of decide, exposed and true; supporting pages after it | What to decide, by when, on what basis |

These are starting compositions, not ten prescribed outlines. Use supplied leads,
key values, tables, cards, images or callouts only when they help the reader. Image
rights and evidence status remain separate. Extend the appropriate adapter when
its layout cannot express the justified direction; do not silently substitute the
old report template or a generic unbranded export.

## Jerry's design source

[Jerry's public repository](https://github.com/jkou-cmd/use-rovn-design-system)
was fetched at revision `f00d0183e6353d5953c2a4a7dca700c68da1a5b1` on 3 October 2026.
The original [Paper capture](../design/paper/README.md) provides 17 reference frames.
The cover (`OC9-0`), section typography (`TTI-0`), components (`UBS-0`) and
continuation grid (`U0I-0`) informed this revision. The original mark, typographic
contrast and asymmetric navigation are retained; the original paper-colored
canvas and automatic amber image headers are not current defaults.

Consult the [resource catalog](research/research-and-resource-catalog.md) for
family-specific conventions and the [taxonomy](research/document-taxonomy.json)
for specialist routes. Reference coverage is broader than implemented adapters.

## Review the actual result

Inspect every exported page at reading size. Check headline wraps, hierarchy,
small type, line length, page rhythm, source retention, contrast, table continuation,
stranded headings and nearly empty spill pages. Compare relevant families side by
side when changing the system: useful structure should differ while the brand
remains recognizable. Show one considered result, not an endless loop of references.

`examples/professional/brand-editorial.json` exercises the actual current renderer,
including the exact logo, display type, cards and authored ink callout. It is a
design specimen, not a company performance claim or a universal template. The
regression gallery supplies content/pagination evidence, not an aesthetic grade.

`report-v1` remains only for explicit historical reproduction and reference tests.
Ordinary inputs, including old prepared JSON, use the professional route. Unsupported
legacy fields require an explicit content-preserving adaptation. Live websites and
apps are not redesigned or deployed by changing this local document system.
