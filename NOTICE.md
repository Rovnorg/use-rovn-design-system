# Attribution and usage restrictions

## Upstream source

This GitHub fork extends [jkou-cmd/use-rovn-design-system](https://github.com/jkou-cmd/use-rovn-design-system), starting from commit `f00d0183e6353d5953c2a4a7dca700c68da1a5b1`. The upstream commit history, design resources and attribution are retained.

The fork adds document-family routing, professional narrative rendering, bounded DOCX/PPTX/XLSX adapters, research references, examples and tests. Publication does not imply upstream endorsement of these extensions.

## No blanket license

At publication preparation on 11 September 2026, the upstream repository did not include a general software license. This fork does not add one or purport to relicense upstream content. Public visibility and GitHub's platform-level fork permissions are not a general grant of open-source, commercial-use or redistribution rights. See [GitHub's licensing guidance](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/licensing-a-repository) and obtain any additional permissions needed from the applicable rights holders.

The upstream restriction is preserved: supplied brand imagery is included for this project's use; this repository does not grant additional redistribution rights to imagery. Rōvn branding and other marks remain subject to their respective owners' rights. Public availability is not an endorsement or trademark license.

## Separately licensed materials

- Font license notices are retained under [`assets/fonts/`](assets/fonts/). [`assets/fonts/allo-static/`](assets/fonts/allo-static/) holds modified versions of Allo: static instances at three weights, made with `scripts/build-allo-static.py`. They stay under the SIL Open Font License 1.1, and [`SOURCE.txt`](assets/fonts/allo-static/SOURCE.txt) records the changes and file hashes.
- Lucide attribution and its license are retained in [`licenses/lucide.txt`](licenses/lucide.txt).
- The Common Paper mutual NDA source and extracted example retain their CC BY 4.0 attribution, immutable source reference and modification record in [`examples/professional/sources/commonpaper-nda/PROVENANCE.md`](examples/professional/sources/commonpaper-nda/PROVENANCE.md). That license does not extend to the rest of this repository.
- Third-party dependencies retain their own licenses in their published packages. Locked versions are in `package-lock.json`. The structured records add Ajv (MIT) and qrcode-generator (MIT), and the tests add jsQR (Apache-2.0); dependency licensing does not license this repository's other materials.
- External research links are references, not bundled licenses or permission to reproduce linked works.

Keep the relevant notices with any authorized copies. Do not treat synthetic examples as company facts, approved pricing, legal advice or signature-ready documents.
