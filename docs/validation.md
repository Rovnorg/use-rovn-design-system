# Validation record

## Version 0.3.0, structured records: 25 December 2026

Adds the `hire-audit` and `revalidation-brief` families, signed receipts, a QR code,
schemas, examples and sample PDFs. See [structured records](structured-records.md).
Same machine and versions as the entry below.

### Results

- `npm test`: 102 of 102 passed, none skipped. The suite had 46 tests before the
  structured records. The 56 new ones are in `tests/receipt.test.mjs` (9),
  `tests/structured.test.mjs` (21), `tests/structured-print.test.mjs` (21) and
  `tests/routes.test.mjs` (5).
- Samples: physician audit 7 pages, nurse audit 6, executive brief 7. All 20 pages were
  looked at in colour and three of them in grey. A test renders them again and compares
  words, fonts, links and the pixels of every page.
- `pdffonts` on the three samples: Allo Regular, Medium and SemiBold, Crimson Pro Regular
  and Medium, and Fragment Mono Regular. All are embedded CID TrueType subsets with a
  Unicode map. None is Type 3.
- Seven records are rendered in the tests: a short, a typical and a stress record for
  each family, and the nurse audit. The stress records hold 60 facts or 60 enrollments,
  very long names and long statutes, and run to 43 and 44 pages. On every page no word
  crosses a side margin, enters the header or footer, or prints over another. No page
  ends on a heading, every continued evidence or enrollment table repeats its column
  heads, and neither table begins or ends with one row alone on a page.
- Computed print sizes in the same seven records: nothing below 8 pt, and running text at
  9.5 pt or more.
- The same seven records in HTML at 390, 768 and 1280 pixels: no sideways scroll, no
  clipped text, and no text under 12 pixels on a phone.
- Receipts: one bit was changed in every byte of a signed file, and a byte was removed
  and added at every fifth position. All failed the check. So did a change to each single
  value in the record. A file with its keys in another order passes and prints the same
  page. OpenSSL verified both sample signatures from hashes computed separately in Python.
- The QR code was read from the rasterized PDF page at 100, 150 and 300 dpi and matched
  the printed address each time. No phone camera or paper print was used.
- Tests run the render, prepare, export, gallery, sign and check scripts from the command
  line. The gallery script built all 12 examples without a failure, and the ten narrative
  PDFs kept the page counts they had before this version.
- 20 faults were planted in copies of the repository, among them an amber status, a code
  for another address, a Type 3 font, a stale sample logo, a repeated key and an old check
  behind a yes. The first run caught 17. One fault changed no page where it was planted,
  and was caught once it was planted in the logo file. Two were real gaps in the tests: a
  work restriction in the health words, and control characters in an error message. Both
  tests were extended, the error messages were hardened, and all 20 are now caught.
- A later review changed four things: the label beside the QR code in a synthetic record,
  the advice for a background check step that is out of order, the next step in the nurse
  sample, and the note that the days of overlapping applications are added together. The
  nurse example was signed again, the samples were rebuilt with the same page counts, and
  all 20 pages were looked at again in colour. The new test for the advice failed on each
  of three planted faults.
- The explicit `report-v1` render of `examples/sample.md` is still byte-identical HTML.
- `npm audit` reports 13 advisories in existing dependencies (11 high, 2 moderate). The
  count was 13 before the three new packages. None was fixed here.

### Not verified, and known limits

- `verify.rovn.to` was not opened. Samples say their address holds no live record, and a
  real audit must state what was seen of the service.
- Legal citations were read from search index copies of official pages, not from the
  pages. No lawyer or compliance officer reviewed the templates.
- Three points could not be confirmed from the index copies: the day on which a stay of
  enrollment starts, what the final rule of November 9, 2026 changes in 42 CFR 424.540,
  and whether the CMS list now gives due dates to individual practitioners. The brief
  prints the first two as open. It gives two practitioners an invented due date.
- No screen reader, PDF/UA or PDF/A check was run. Files were not printed on paper.
- The text rules read English patterns and miss other wording. These were tried and
  passed: "Takes insulin", "Has epilepsy", "About forty rows are late", "The Rōvn team
  looked it up", and an approver with an invented human name. A person has to read every
  record before it is signed.

## Version 0.3.0, type and colour foundation: 25 December 2026

Allo replaces Inter on the professional route, colours move to `src/tokens.css`,
status gains its own marks and colours, and amber is limited to editorial use. Run
on Linux with Node.js 22.24.0, the pinned Playwright 1.63.0 with Chromium
159.0.8154.112, and Poppler 24.02.0.

### Results

- `npm test`: 36 of 36 passed before the change, 46 of 46 after it. Ten tests are
  new. Existing expectations changed only for the typeface, the ink, amber and rule
  colours, and the renderer file list in the provenance hash.
- The ten narrative fixtures and the brand specimen produced 22 PDF pages, the same
  page count per file as before the change. All 22 pages were looked at.
- `pdffonts` on all 11 PDFs lists only Allo, Crimson Pro and Fragment Mono. Before
  the change, page numbers in nine of the 11 were set in Liberation Serif and inline
  code in the technical report in DejaVu Sans Mono, because the footer face was not
  loaded and inline code had no face assigned. Both are fixed, and each QA record now
  lists `embeddedFonts` and warns when a system fallback was used.
- Chromium's per-node font report confirms that `ō`, the digits, `✓`, `✕` and `○` are
  drawn in Allo in body text, that `ō` and the digits are drawn in Crimson Pro in
  display text and Fragment Mono in code, and that oblique and bold oblique use the
  real oblique files. Tabular figures have equal widths in Allo tables and Crimson
  Pro key values.
- Text extraction found 398 of 398 checked source fields, two of them by word
  position because Poppler joins a word that breaks at its own hyphen. No word sits
  outside the page area. No produced page of our own copy contains an en or em dash.
- 33 of 33 HTML width checks (11 files at 390, 768 and 1280 pixels) had no horizontal
  page overflow.
- The explicit `report-v1` render of `examples/sample.md` is byte-identical HTML before
  and after the change.
- Six deliberate faults were injected to test the new checks: an amber status token, a
  literal colour in a template, the arrow ligature switched on, the font load removed,
  inline code without its face, and a status without its mark. Two were missed at
  first; the checks were corrected and all six now fail as they should.

### Defects found and fixed on the way

- A paragraph containing `&`, `<` or `>`, or code containing a generic such as
  `Array<string>`, was refused as "Content changed or missing" although it rendered
  correctly. The check now compares the characters a reader sees.
- Word files left the line spacing rule unset, and LibreOffice clipped the lockup. The
  rule is now written as automatic and the lockup renders whole in LibreOffice 24.2.7.2.
- The slide footer misspelt the brand. It now reads Rōvn.

### Not verified, and known limits

- Microsoft Word, PowerPoint and Excel were not available. The memo, deck and workbook
  were opened only in LibreOffice, without the brand fonts installed, so every face was
  substituted. No claim is made about native Office typography.
- In narrative documents Chromium embeds variable fonts, and the Allo obliques, as Type 3
  fonts. The structured records above do not have this limit. Text is
  selectable and outlines are vector, but a print shop's preflight may flag Type 3. No
  file was sent to a printer or checked against PDF/X, PDF/A or PDF/UA.
- None of the three faces covers Chinese, Japanese or Korean text, emoji or the heavy
  check mark. Such characters fall back to a system font and are reported.
- A clause without a title prints its number on a line of its own. That predates this
  change and is unchanged.

## Editorial document upgrade: 3 October 2026

The type and colour in this entry were replaced on 25 December 2026. It is kept as
the record of what was tested then.

This revision restores the original Rōvn mark and editorial typography on pure-white
reading surfaces. It adds real normal/italic variable-font registration, distinct
family compositions, deliberate amber, optional authored emphasis panels, and
renderer provenance covering code, styles, logo and embedded fonts. The skill
selects a composition for the reader and occasion before rendering. Ordinary
prepared JSON no longer selects the historical report layout implicitly.

### Verified scope

- Full repository suite: 36/36 passed; after final native metadata/font-preflight
  polish, affected Office suite: 8/8 passed.
- Eleven narrative fixtures produced 22 PDF pages: memo 1, letter 1, pricing 1,
  case-study 1, business-plan 5, report 3, proposal 2, board 2, SOP 2, legal 3,
  plus the one-page brand specimen. Every page was inspected.
- Independent extraction found all 403 checked source fields and no text outside
  page bounds. This checks phrase presence, not exhaustive semantic equality.
  Intentional CSS uppercase on the specimen eyebrow was accounted for.
- All 33 HTML width checks passed at 390, 768 and 1280 pixels. Wide tables scroll
  inside their containers on mobile; the document canvas remains white.
- Regression checks cover reader-action routing, legacy-input routing, original
  logo presence, variable/italic font registration and emphasis-panel contrast.
- A read-only reviewer found no material blocker in the inspected final PDF/HTML
  fixtures. This is bounded evidence, not a universal aesthetic or format grade.

### Reproduce the candidates

```sh
npm ci
npm run setup
npm test
node scripts/build-professional-gallery.mjs output/gallery
node scripts/render.mjs examples/professional/brand-editorial.json --out output/brand-editorial.pdf --screenshots
```

PDF inspection also requires Poppler. Keep generated source, PDFs, page PNGs, QA
records and artifact hashes together. Task-specific local evidence and private
working documents are intentionally not part of this repository. The bundled
fixtures are synthetic, except the attributed and pinned Common Paper reference.

### Editable-format limits

The final memo was rendered in Microsoft Word 16.0.20430.20092. Its logo and layout
were inspected; Word substituted Calibri/Cambria for missing desktop fonts. The
six-slide presentation and three-page workbook were rendered and inspected in
LibreOffice 26.2.3.2; the presentation display face was substituted with DejaVuSans.
These checks do not establish exact native brand-font fidelity or Microsoft
PowerPoint/Excel visual equivalence. Matching desktop fonts are required. PDF/HTML
embeds the intended faces and is the visual reference.

Office packages contain native editable text, tables and values, but do not embed
the declared fonts. ExcelJS writes supplied cached formula results; it does not
calculate formulas. Professional PDF renders linked endnotes, not page-associated
footnotes. Accessibility, PDF/A, PDF/UA, PDF/X and execution-readiness certifications
are not claimed. Unsupported components fail explicitly; see [Office formats](office-formats.md).

This supersedes the rejected warm-paper and sterile tiny-accent design directions.
The original source captures remain unchanged. Publication on a Rōvn branch does
not imply acceptance into Jerry's upstream or deployment to existing live surfaces.
The historical validation below concerns only the explicit `report-v1` route.

## Historical report-v1 evidence

Validated on 2026-09-08 with Node.js 22+ and the pinned Playwright Chromium 153.0.8010.12 on macOS. Dependency versions are locked in `package-lock.json`.

## Design fidelity

All 17 selected Paper frames are captured as original inline JSX and PNG references. Every remote image is mapped to local assets. The reference renderer uses the same font alias resolution, whole-pixel line heights, and captured symbol glyphs as the report renderer.

After converting Paper's Display P3 references to sRGB, mean absolute RGB-channel differences range from **0.1780 to 0.6318 out of 255**. Pixels whose largest channel difference exceeds 20 account for **0.0274% to 0.3567%** of each frame. [Per-frame results](../design/paper/reference-comparison.json) are retained. The comparison command fails above 0.75 average channel difference or 0.5% significant pixels; visual review remains required.

These measurements compare the complete original templates with the same sample copy. They validate the template extraction, fonts, artwork, and normalization; they do not prove that every possible new document is laid out correctly. New reports use those component subtrees with variable content and measured pagination. Fonts, sizes, colors, geometry and component styling remain template-controlled. Raster output can differ across PDF viewers and operating systems.

## Functional checks

`npm test` passes seven tests covering:

- Stable IDs through prepared-content editing, section numbering through AA and beyond.
- Markdown heading/list structure, links, emphasis, exact code, footnotes, and explicit references.
- DOCX title/section, bold text and table import using a real minimal DOCX fixture.
- Unsupported component rejection, inline sanitization, local image embedding and amber-image restrictions.
- A sample with eight body pages, two dark pages, fixed ToC/appendix artwork, image columns and the 377 px image band.
- A long report with a multi-page ToC and appendix, 27 main sections, long prose, 35 table rows, split cards, and 150 lines of code. All content fields survive pagination; literal code preserves whitespace. Table headers repeat, ToC labels resolve to target page numbers, footnotes stay with citations, and dark pages remain nonadjacent and within the requested fraction.

The sample PDF has 12 physical pages: cover, two ToC pages, eight body pages, and appendix. Printed numbering starts at 1 on the first ToC page. Its PDF page boxes are 612 × 792 points, and its contents links are actual PDF link annotations. The HTML includes local fonts and imagery as data URLs and has no runtime JavaScript after export. PDF text is selectable; Chromium may embed variable-font glyphs as Type 3 outlines rather than named TrueType font subsets.

## Reproduce

```sh
npm ci
npm run setup
npm run build:templates
npm test
node scripts/verify-reference.mjs
python3 scripts/compare-reference.py --check
npm run render -- examples/sample.md --screenshots
```

The Python comparison requires Pillow and NumPy. It is separate from `npm test` so normal generation does not require Python. PDF visual inspection can use `pdftoppm`; PDF structure can be inspected with `pypdf`.

## Boundaries

- The invoking agent performs permitted light editing and component selection. The renderer does not call a model or rewrite facts. Its preservation check covers pagination, not editorial changes made before rendering.
- Oversized fixed cover copy, unsupported Word objects/equations, very long footnotes, or unsplittable components produce actionable errors. Editorial restructuring must preserve the original content.
- Arbitrary new fonts, non-Latin scripts, emoji, and new component designs have not been validated. The original list-circle and footer-dot symbols are bundled Paper exports to avoid operating-system fallback for those specific glyphs.
- No slideshow or slide-deck renderer is implemented. The content model and assets are separated from the report template for a future format adapter.

## Research-report regression

The supplied nursing-onboarding Markdown was rendered as 26 pages: cover, two contents pages, 14 body pages (three dark), and nine appendix pages. An independent preparation check retained all 142 original non-separator content blocks. The renderer verified 376 content fields after pagination. The PDF has 37 contents-link annotations and retains the supplied statistics, quotations, and inference/method caveats.

This report exposed three layout/import cases now handled in the shared renderer: Notion `<aside>` callouts, long contents labels wrapping before page numbers, and bibliography entries staying intact when they fit on a fresh page. Footer SVG overflow is explicitly visible to prevent the original tightly bounded logo from clipping at its edge; the 56 px logo and its position are unchanged. All 25 footer logos were checked with at least 16 px right clearance, and the final PDF pages were rendered with Poppler and visually reviewed. Eight automated tests pass, including Notion callouts, fenced HTML preservation, long contents labels and intact bibliography entries.

The report's original research was formatted, not independently fact-checked. Three linked child reports were not attached. Their Notion links were reconstructed from the exported page IDs, but their contents were not incorporated or their accessibility verified. The source, prepared model, and editorial record remain under `output/working/`.

## Version 0.2 controls

Eleven automated tests cover contextual and explicit Lucide icon selection, invalid-name rejection, callouts without icons, Markdown/prepared dark-page settings, and CLI overrides in both directions. Equivalent light-only and mixed-theme reports retain the same page count and content fields. SVG shape counts, 24 px size, inherited stroke colors and dark palette values are checked; light and dark callout renders were also visually reviewed. Lucide is pinned to 1.43.0, and only used icons are embedded in output.
