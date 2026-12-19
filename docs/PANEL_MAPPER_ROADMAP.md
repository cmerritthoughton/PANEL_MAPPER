# Panel Mapper engineering roadmap · M0–M6 (including M1A)

Status: planned, December 18, 2026. Live tracking epic: [#13](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/13). Product requirements: [PANEL_MAPPER_PLAN.md](PANEL_MAPPER_PLAN.md). Panel Foundry's top development priority is [I5 / #303](https://github.com/cmerritthoughton/COMIC_FOUNDRY/issues/303). M0 implementation passed automated conformance and actual graphical handoff. The owner approved M1A recognition accuracy as a separate milestone on December 18, 2026; track actual completion in GitHub and record delivery evidence in this document only when shipped.

## Architecture

Separate local companion in its own repository, with no duplicate geometry/editor. PM-01 selects native Swift/Core Graphics for macOS first; see [runtime decision and benchmark](PANEL_MAPPER_RUNTIME.md). Final packaging validation remains PM-06. M0 contract is implemented; automated conformance and manual graphical synthetic UI handoff passed. The benchmark prototype is implemented. PM-02 native ingestion is merged ([PR #14](https://github.com/cmerritthoughton/PANEL_MAPPER/pull/14)); see [implementation and evidence](PDF_INGESTION.md). PM-03 recognition is merged ([PR #15](https://github.com/cmerritthoughton/PANEL_MAPPER/pull/15)); see [recognition evidence](PANEL_RECOGNITION.md). PM-04 editable export is merged ([PR #16](https://github.com/cmerritthoughton/PANEL_MAPPER/pull/16)), with graphical synthetic editor handoff verified; see [export evidence](PANEL_EXPORT.md). PM-05 native Swift/JavaScriptCore conversion is merged ([PR #17](https://github.com/cmerritthoughton/PANEL_MAPPER/pull/17)); see [conversion evidence](CONVERSION_ENGINE.md). Native JavaScriptCore supersedes the prior blocked WebKit runtime probe. A standalone app and initial gutter-first correction merged in PR #18. Student release remains gated by M1A recognition accuracy and independent disconnected acceptance; see [M1A milestone](RECOGNITION_ACCURACY_MILESTONE.md).

```
Local PDF
  → decoder / source-page metadata and transforms
  → vector evidence and bounded raster fallback
  → candidate detection and normalized observed regions
  → editable geometry adapter / shared contract
  → validation and art-free archive + local diagnostics
  → Panel Foundry Open project / existing editor
```

Keep PDF decoding, recognition, conversion and persistence separate. Shared model and fixtures, versioned together; one authoritative contract. Stable page/panel IDs and source page index; one source PDF page to one output page, even for wide spreads and non-story pages. No silent aspect ratio changes, artificial bleed or dropped pages. Handle true unsupported documents with clear errors; uncertain panel detections are nonfatal. Never embed source PDF, rasters or artwork in output.

## Milestones and release gates

| Milestone | Outcome | Gate | Depends on |
| --- | --- | --- | --- |
| M0 · Foundation | Documented portable shared contract | Independent producer's art-free project opens, saves and reopens with geometry intact; legacy files continue to open. | — |
| M1 · Panel-only MVP | Local conversion and edit handoff | Whole fixture books converted, exact page count, no source art, bounded processing, offline workflow, progress/cancel and diagnostics; clean synthetic panel geometry benchmark and user-authorized acceptance run. | M0 |
| M1A · Recognition accuracy | Verified panel detection and export fidelity | Frozen manually annotated local benchmark, owner-confirmed targets, independent held-out test and no synthetic regressions; see [#20](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/20). | M1 working development candidate |
| M2 · Complex geometry | Angled, overlapping, inset and inferred panels | Supported geometry editable; remaining gaps classified and logged. | M1A, M1 release |
| M3 · Balloon mapping | Editable balloon/caption bodies, tails and connections | Shapes import without invented dialogue; unsupported geometry logged. | M1A, M1 release |
| M4 · Lettering | Embedded PDF text, later local OCR | Text and supported emphasis/placement editable; OCR separately optional and benchmarked. | M3 |
| M5 · Analysis | Fast deterministic statistics | Exact synthetic data; missing lettering is unknown, not zero. | M1A, M1 release; optional enrichment after M3/M4 |
| M6 · Advanced analysis | Shot choices and perspective hypotheses | Prototype evaluation justifies any implementation; editable metadata when viable; ambiguity remains unknown. | M1A/M5 for shots; M2 and shot evaluation for perspective |

**MVP development candidate is implemented; student release requires M1 and M1A.** M2–M6 remain later features, not release blockers. M2, M3 and M5 may follow independently after both M1 release and M1A qualification; complex-specific balloon support can be refined once M2 is available. Do not add OCR, shot analysis, perspective or decorative contour tracing to the MVP scope.

## Issue register

Relative sizes S/M/L describe complexity, not hours or deadlines; P0 is the approved current top priority. P1 MVP, P2 post-MVP, P3 later lettering, P4 discovery. All issues have acceptance evidence in their live GitHub bodies.

| ID | GitHub | Milestone | Priority | Size | Work | Blocked by |
| --- | --- | --- | --- | --- | --- | --- |
| I5 | [#303](https://github.com/cmerritthoughton/COMIC_FOUNDRY/issues/303) | M0 | P0 | L | Shared versioned project file specification — implemented, automated conformance passed; manual UI check remains | — |
| PM-01 | [#304](https://github.com/cmerritthoughton/COMIC_FOUNDRY/issues/304) | M1 | P1 | S | Fixture corpus, benchmark and runtime decision — built; benchmark and tests passed | I5 ([#303](https://github.com/cmerritthoughton/COMIC_FOUNDRY/issues/303)) |
| PM-02 | [#1](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/1) | M1 | P1 | M | Build bounded local PDF ingestion and coordinate normalization — merged and tested | I5 ([#303](https://github.com/cmerritthoughton/COMIC_FOUNDRY/issues/303)), PM-01 ([#304](https://github.com/cmerritthoughton/COMIC_FOUNDRY/issues/304)) |
| PM-03 | [#2](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/2) | M1 | P1 | L | Detect straight-sided panels, gutters, margins and reading order — merged and tested | PM-01 ([#304](https://github.com/cmerritthoughton/COMIC_FOUNDRY/issues/304)), PM-02 ([#1](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/1)) |
| PM-04 | [#3](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/3) | M1 | P1 | L | Translate observed layouts into editable shared project files — merged; graphical synthetic handoff verified | I5 ([#303](https://github.com/cmerritthoughton/COMIC_FOUNDRY/issues/303)), PM-02 ([#1](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/1)), PM-03 ([#2](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/2)) |
| PM-05 | [#4](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/4) | M1 | P1 | M | Implement unattended batch conversion and compact diagnostics — merged and tested | PM-02 ([#1](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/1)), PM-03 ([#2](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/2)), PM-04 ([#3](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/3)) |
| PM-06 | [#5](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/5) | M1 | P1 | M | Ship local panel-only MVP and verify editor handoff | PM-01 ([#304](https://github.com/cmerritthoughton/COMIC_FOUNDRY/issues/304)), PM-04 ([#3](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/3)), PM-05 ([#4](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/4)) |
| M1A | [#20](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/20) | M1A | P0 | L | Recognition accuracy — eight issues [#21–#28](RECOGNITION_ACCURACY_MILESTONE.md); RA-01 first | Existing M1 working candidate (not #5 closure) |
| PM-07 | [#6](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/6) | M2 | P2 | L | Expand mapping to complex geometry and edge cases | PM-06 ([#5](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/5)), M1A ([#20](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/20)) |
| PM-08 | [#7](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/7) | M3 | P2 | L | Map editable balloon bodies, captions, tails and connections | PM-06 ([#5](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/5)), I5 ([#303](https://github.com/cmerritthoughton/COMIC_FOUNDRY/issues/303)), M1A ([#20](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/20)) |
| PM-09 | [#8](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/8) | M4 | P3 | M | Recover editable lettering from existing PDF text objects | PM-08 ([#7](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/7)), PM-02 ([#1](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/1)) |
| PM-10 | [#9](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/9) | M4 | P3 | L | Add optional local OCR for scanned or outlined lettering | PM-09 ([#8](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/8)) |
| PM-11 | [#10](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/10) | M5 | P2 | M | Compute inexpensive layout and lettering statistics | PM-06 ([#5](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/5)), M1A ([#20](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/20)) |
| PM-12 | [#11](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/11) | M6 | P4 | L | Evaluate local shot-choice recognition and write supported shot tags | PM-06 ([#5](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/5)), PM-11 ([#10](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/10)), M1A ([#20](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/20)) |
| PM-13 | [#12](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/12) | M6 | P4 | L | Evaluate local perspective reconstruction and export editable guides | PM-07 ([#6](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/6)), PM-12 ([#11](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/11)) |

## Critical path and work order

1. I5: define, implement and validate common file contract.
2. PM-01: fixtures, baseline and stack decision; establish hardware and performance measurements.
3. PM-02: local source decoding and normalization.
4. PM-03: panel recognition; ordinary straight-sided layouts first.
5. PM-04: translate measured geometry into real editable Panel Foundry projects.
6. PM-05: unattended batch processing and compact diagnostic output.
7. PM-06: local MVP packaging and full editor handoff (working candidate).
8. M1A: local annotated baseline, adaptive recognition and competing evidence, export fidelity, independent held-out qualification ([RA-01–08](RECOGNITION_ACCURACY_MILESTONE.md)). Start from candidate; #5 closes only after M1A and offline acceptance.

After M1A passes and MVP releases, expand geometry and balloon recognition first by educational utility and measured frequency. PM-11 can run after M1A and M1 complete and does not require any OCR. PM-12 and PM-13 are evaluation-first, not commitments to expensive inference.

## Per-issue engineering cards

### PM-01 — Define fixture corpus, benchmark and local-runtime decision ([#304](https://github.com/cmerritthoughton/COMIC_FOUNDRY/issues/304))

Create small original synthetic vector PDFs and rasterized variants with truth geometry. Include 1/2/3-tier, staggered, asymmetric gutters, four/six/nine panel, borderless/infinite, bleed, rotation, covers/blank, a wide PDF page and mixed page sizes. Include adversarial internal artwork-like lines rendered from original simple shapes. Compare installed/embeddable PDF decoders and classical vision paths; choose local runtime and packaging based on measured memory, speed, license/distribution suitability and offline operation. Establish one shared truth coordinate convention with I5. Do not rely on source books in CI.

**Acceptance:**
- [ ] Fixture manifest supplies expected page sizes, borders, panel IDs/order, normalized polygons and source page count.
- [ ] A repeatable benchmark reports count precision/recall, geometry IoU/edge errors, exact page count, p50/p95 ms/page and peak memory; record hardware and baseline rather than invent an SLA.
- [ ] A written decision selects the smallest viable offline runtime and libraries; synthetic 250-page stress file is generated on demand.

### PM-02 — Build bounded local PDF ingestion and coordinate normalization ([#1](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/1))

Inspect PDFs locally; enumerate every source page in original order; resolve CropBox/MediaBox, rotation, actual aspect ratio and vector path/text metadata when available. Render page-at-a-time with bounded resolution/memory when required. Provide decoder interface to recognition without exposing PDF contents to network. Preserve source page index and dimensions, including wide spreads as single PDF pages. Explicit validation for unreadable/encrypted files and current contract page-count limits.

**Acceptance:**
- [ ] Fixture rotation and box transforms round-trip to known coordinates with no stretch; wide/mixed sizes and non-story pages retained.
- [ ] Scanned PDFs decode and vector PDFs expose local geometry; no network or API-key requirement.
- [ ] Corrupt/encrypted/unreadable PDFs fail with actionable error; cancellation releases resources.

### PM-03 — Detect straight-sided panels, gutters, margins and reading order ([#2](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/2))

Implement deterministic candidate extraction from vector strokes/clipping where meaningful and raster thresholding, lines, contours, gutter evidence otherwise. Merge evidence, reject internal artwork-like rectangles where possible, estimate panel bounds and border presence independently from page-edge reach, and infer LTR/RTL order. Support ordinary axis-aligned layouts and simple full-page infinite/full bleed; uncertain pages produce best supported candidate or unframed full-page region, marked inferred. Preserve unequal widths and margins; no regularization beyond straight-line approximation.

**Acceptance:**
- [ ] All unambiguous clean rectilinear fixtures have exact panel count/order; target IoU >=0.95 on those fixtures (not a promise for real comics).
- [ ] Raster and PDF-vector benchmark results recorded separately; complexity and ambiguity never stall the job.
- [ ] Synthetic borderless, full-bleed, blank and artwork-like rectangle fixtures exercise the fallback and explicitly distinguish measured vs inferred geometry.

### PM-04 — Translate observed layouts into editable shared project files ([#3](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/3))

Implement a producer adapter against I5's authoritative serializer/validator. Map source-page coordinates and IDs to editable model, reconstruct margins, nonuniform gutters, border visibility, independent infinite/full-bleed flags, reading order and source roles without silent repagination. Do not choose a nearby preset when measured editable geometry is representable. Preserve source geometry where contract permits; when approximation necessary report the actual difference. No embedded PDFs, rough images, thumbnails, or source artwork.

**Acceptance:**
- [x] Independently produced .panel-foundry.zip opens in existing Open project, saves/reopens and preserves editable panels and page sequence.
- [x] Golden fixture renderer comparison verifies positions, proportions, margins, and gutters; acceptance uses actual rendered geometry.
- [x] Archive inspection confirms only contract-approved project/diagnostics assets and no source art; invalid export fails before overwrite.

### PM-05 — Implement unattended batch conversion and compact diagnostics ([#4](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/4))

Wire ingestion, detection, adapter and validated export as a reusable local engine behind a CLI/API. Read one page at a time, provide progress and cancel, recover from page-specific recognition problems via flagged fallback; fatal input/output errors remain explicit. Include per-page status, observed/inferred/approximate tags and reason codes; distinguish detection, representation and rendering gaps. Summarize recurring features as development opportunities. Keep report local and compact; no automatic issue posting.

**Acceptance:**
- [x] One command converts fixture books without prompts mid-run and outputs a project plus diagnostic report; IDs/page counts match.
- [x] A deliberately failing page leaves the remaining pages mapped and a valid placeholder, while cancellation never claims a full conversion succeeded.
- [x] 250-page stress fixture reports elapsed time and peak memory; no retained source rasters or network calls.

### PM-06 — Ship local panel-only MVP and verify editor handoff ([#5](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/5))

Build minimal separate local front end or launcher over the engine (choose PDF, LTR/RTL, map, progress, cancel, save project/report). Package the first supported platform, prioritize macOS given current project environment, document installation and offline use. No editor/correction view, OCR, cloud, or analytical dashboard. Verify the actual local Panel Foundry open/edit/save workflow and provide release checklist.

**Acceptance:**
- [ ] A student converts a PDF end-to-end without network, opens mapped result in Panel Foundry and edits a panel.
- [x] All PDF pages including non-story pages are represented; output has no artwork; unsupported size/format errors clear.
- [x] Fixture suite, recorded benchmark, privacy checks, package launch and one user-authorized representative book acceptance run pass or limitations are documented before release.

Development candidate: actual app and editor handoff are verified; physically disconnected use remains pending, and representative book fidelity is not accepted. See [local MVP and gates](LOCAL_MVP.md).

### PM-07 — Expand mapping to complex geometry and edge cases ([#6](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/6))

Progressively detect angled cuts, staggered divisions, insets, overlaps, polyptychs, straight-sided irregular contours, implied panels and complex spreads using existing geometry capabilities. Preserve PDF page count and distinguish observed from inferred boundaries. Compare against real editor-rendered geometry; prioritize gaps by frequency and educational importance. New primitives need separate shared-contract and Panel Foundry issues before use; do not force grid snapping or trace decorative irregularities.

**Acceptance:**
- [ ] Golden complex fixtures include expected geometry and order; supported structures are editable after import.
- [ ] Unsupported contours/occluded regions are tagged and approximate rather than blocking conversion.
- [ ] Report includes specific feature gaps with reproducible synthetic examples; no automatic source upload.

### PM-08 — Map editable balloon bodies, captions, tails and connections ([#7](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/7))

Locate and associate supported balloon/caption shapes with panel IDs, infer body bounds, shape family, tail endpoints, connectors, stacking/reading order and crossings; identify thought, shout, whisper, captions and sound effects when evidence supports it. Keep body geometry independent of text. Ensure empty balloons remain visible/editable; if current model cannot render them without placeholder text, change shared support deliberately. Do not invent dialogue. Complex unsupported forms reported for editor backlog.

**Acceptance:**
- [ ] Original synthetic pages with plain, caption, thought, burst and joined shapes reconstruct editable bodies and tails without source art or invented text.
- [ ] Panel association, geometry and ordering verified in real renderer; cross-panel balloons approximated/logged if unsupported.
- [ ] Confidence gaps don't block panel-only conversion; balloon pass can be turned off.

### PM-09 — Recover editable lettering from existing PDF text objects ([#8](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/8))

Extract embedded PDF text locally, tie to recognized balloons/captions, preserve text, positioning, line breaks, capitalization, relative size, alignment, bold/italic as available. Keep native editable text and appropriate substitute font; no typeface tracing. Unknown/non-extractable lettering remains unknown, not invented or treated as silent.

**Acceptance:**
- [ ] Synthetic embedded text, mixed emphasis and multiline samples import with exact text and supported style/placement; no needless raster/OCR processing.
- [ ] Mismatched text association and unsupported text formatting produce explicit diagnostics.
- [ ] No copying font files or raster art into project.

### PM-10 — Add optional local OCR for scanned or outlined lettering ([#9](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/9))

Only after embedded-text path is proven, benchmark small local OCR on cropped recognized regions. Make OCR opt-in, bounded and offline. Preserve readable text, casing, breaks and style hints where feasible; uncertainty stays explicit, no hallucinated words, no expensive full-page model passes.

**Acceptance:**
- [ ] Benchmark on authorized/synthetic scanned balloon samples reports character/word error rate and time/memory.
- [ ] Low-confidence or unavailable OCR is marked unknown; no conversion abort; no network dependency.
- [ ] Output can be saved and edited in Panel Foundry using only supported lettering representation.

### PM-11 — Compute inexpensive layout and lettering statistics ([#10](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/10))

Pure deterministic statistics from saved panel maps: panel distributions, area/aspect, margins/gutters, repeat-layout signatures, full-bleed/infinite frequency, sequential variation. Add balloon areas, words and silent panels only when respective data known; unknown is not zero. Reuse existing Panel Foundry dashboard/read model and digital edition geometry where relevant rather than duplicate analysis. Provide compact local report (JSON/CSV or existing display) with source page index.

**Acceptance:**
- [ ] Synthetic totals and sequence measures verify exactly; geometry-only reports exclude text claims.
- [ ] No extra image processing or model calls; speed recorded for long book.
- [ ] Later balloon/lettering fields expand report without breaking panel-only consumers.

### PM-12 — Evaluate local shot-choice recognition and write supported shot tags ([#11](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/11))

Research/benchmark inexpensive classical or optional local model approaches only after owner reviews cost and educational utility; classify framing/shot size and camera angle when supported, distinguish observed/inferred/unknown, never infer focal length from framing alone. Use existing shot metadata in app/shots.ts and shared contract. No remote inference or generated art.

**Acceptance:**
- [ ] A repeatable evaluation on authorized annotated samples reports confusion/unknown rates, time and memory; no accuracy claims without data.
- [ ] Proceed to integration only if measured results merit it; unknown retained when ambiguous.
- [ ] If implemented, tagged shots appear in existing Panel Foundry Panels/Book tools and survive round-trip.

### PM-13 — Evaluate local perspective reconstruction and export editable guides ([#12](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/12))

Prototype vanishing-direction and horizon estimation from line families within suitable mapped panels; assess robust candidate clustering and ambiguous/curvilinear cases. Map supported estimates to existing perspective grid records (app/perspective.ts and project model). Do not promise a unique 3D camera reconstruction or confuse decorative contours with geometric lines. Distinguish off-frame vanishing points and underdetermined cases. No cloud processing.

**Acceptance:**
- [ ] Synthetic perspective scenes validate known vanishing directions/horizon with measured error; report ambiguous cases and runtime.
- [ ] Only supported, sufficiently credible constructions become editable guides, otherwise no guide plus diagnostic.
- [ ] If viable, guides display and round-trip in existing Panels tab; users can refine them there.

## Test, privacy and release policy

- Use original synthetic fixtures and authorized source documents; do not commit source comic PDFs, artwork or copyrighted sample pages to the repository.
- Establish actual baseline on the target machine, measuring wall time/p50/p95 per page, peak memory, matched-panel IoU and edge error, panel precision/recall, page sequence, and renderer roundtrip. The >=0.95 IoU target applies only to controlled clean geometry fixtures, not arbitrary real comic pages. Set real-book performance/accuracy targets after measurements, not in advance.
- One focused PR per issue or tightly coupled pair, referencing its issue. Run shared contract, recognition and consumer conformance suites; update the actual delivery log with evidence. Future model changes must pass producer and consumer fixtures together.
- No cloud, remote OCR/vision, API key or per-page language-model tokens. Verify offline workflow and package contents. Do not log source text or artwork beyond deliberately exported recognized lettering.
- Diagnostics classify recognition failures versus representational gaps versus rendering/editing gaps. Use findings to prioritize discrete Panel Foundry issues with reproducible synthetic fixtures, never automatically post source content.
- P0 must remain first. No new persistent model feature should preempt I5. M1 and M1A gate any public Panel Mapper release.


## Repository migration (December 18, 2026)

PANEL_MAPPER now owns active PM-02–PM-13 work. I5 (#303) stays in COMIC_FOUNDRY; PM-01 (#304) is historical completed work and its code and benchmark evidence are transferred here. Historical epic #317 remains a record, not the development queue. All new development uses this repository only.

| Original COMIC_FOUNDRY issue | New PANEL_MAPPER issue |
|---|---|
| [#305](https://github.com/cmerritthoughton/COMIC_FOUNDRY/issues/305) | [#1](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/1) |
| [#306](https://github.com/cmerritthoughton/COMIC_FOUNDRY/issues/306) | [#2](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/2) |
| [#307](https://github.com/cmerritthoughton/COMIC_FOUNDRY/issues/307) | [#3](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/3) |
| [#308](https://github.com/cmerritthoughton/COMIC_FOUNDRY/issues/308) | [#4](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/4) |
| [#309](https://github.com/cmerritthoughton/COMIC_FOUNDRY/issues/309) | [#5](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/5) |
| [#310](https://github.com/cmerritthoughton/COMIC_FOUNDRY/issues/310) | [#6](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/6) |
| [#311](https://github.com/cmerritthoughton/COMIC_FOUNDRY/issues/311) | [#7](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/7) |
| [#312](https://github.com/cmerritthoughton/COMIC_FOUNDRY/issues/312) | [#8](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/8) |
| [#313](https://github.com/cmerritthoughton/COMIC_FOUNDRY/issues/313) | [#9](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/9) |
| [#314](https://github.com/cmerritthoughton/COMIC_FOUNDRY/issues/314) | [#10](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/10) |
| [#315](https://github.com/cmerritthoughton/COMIC_FOUNDRY/issues/315) | [#11](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/11) |
| [#316](https://github.com/cmerritthoughton/COMIC_FOUNDRY/issues/316) | [#12](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/12) |
