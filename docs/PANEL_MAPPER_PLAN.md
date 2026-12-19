# Panel Mapper · product and development plan

Decision record: December 18, 2026. Companion to [Panel Foundry's roadmap](https://github.com/cmerritthoughton/COMIC_FOUNDRY/blob/main/docs/ROADMAP.md) and its P0 shared-file-contract issue [#303 (I5)](https://github.com/cmerritthoughton/COMIC_FOUNDRY/issues/303).

Engineering execution: [milestone and issue roadmap](PANEL_MAPPER_ROADMAP.md), tracked in [GitHub #13](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/13).

## Product

**Reverse-engineer the storytelling architecture of a comic without its artwork.**

Input: locally accessible PDF. Output: one editable, art-free Panel Foundry (Comic Panel Creator) project with the same page count and sequence as the PDF. Every source page is retained, including covers, ads, credits, and blank or editorial pages. This is an analysis utility, not a second comic editor.

### Architecture recommendation (for owner review)

Develop Panel Mapper in its own repository, PANEL_MAPPER, as a separate local companion. Comic Panel Creator (COMIC_FOUNDRY) owns the project format and consumer implementation. Isolate the recognition engine from UI and persistence; both products consume the same authoritative versioned project contract and conformance fixtures. The existing editor is the place for manual correction. Later, a Panel Foundry Analysis tab or local import command can call the same engine if the workflow merits integration. Do not build two implementations of mapping or editing.

The independent repository architecture is owner-approved. PM-01 selected native Swift/Core Graphics; distribution is qualified later. No cloud runtime or remote AI service; no API charges, uploads or per-page language-model tokens.

## Product rules (owner-approved)

- Speed and useful structural fidelity beat perfect tracing. Choose the best available interpretation and continue without stopping for confirmation.
- Reconstruct observed position, proportions, panel count, margins, gutter widths, borders and reading sequence as faithfully as the available geometry permits. Initially use straight-line approximations rather than reproducing hand-drawn irregularity.
- Infinite panel = borderless; full bleed = extends to the page edge. These are independent properties. Do not add a border merely because a panel boundary was inferred.
- Non-story pages use observed panels if present; otherwise retain the basic layout, e.g. an unframed full-page region, or a genuinely blank page. Do not synthesize artwork or content.
- One output page per input PDF page, including covers and non-story pages; do not silently split a wide PDF spread into two output pages. Document mixed-size pages, rotations, physical-page-vs-PDF-page conventions and the current 400-page project limit in the contract work. Preserve aspect ratio rather than silently rescaling.
- No source artwork in the exported project, no embedded PDF, raster thumbnails, or retained roughs. Temporary local decoding is allowed; clean up temporary artifacts.
- No dedicated correction workspace initially. Finish conversion even when a page is ambiguous; log approximations and unsupported features. Edit the map in Panel Foundry.
- If existing Panel Foundry geometry or lettering cannot represent a detected feature, produce the closest faithful supported result and record the limitation as a development opportunity. Distinguish detection failures from representation failures.
- Use conventional local PDF/vector processing and image processing first. No generative reconstruction, hosted vision calls or token-expensive pipeline. OCR is late, optional work.
- Built-in analytics should be computed cheaply from existing geometry and metadata rather than asking a model to analyze each page again.

## Staged development

| Phase | Deliverable | Exit criterion |
| --- | --- | --- |
| 0 — P0 | Shared project-file specification, validation, compatibility and fixtures ([#303](https://github.com/cmerritthoughton/COMIC_FOUNDRY/issues/303)) | Independent art-free projects containing representative geometry open, edit, save and reopen in Panel Foundry. Older projects remain supported. |
| 1 — MVP | Local PDF-to-panel mapping, standard straight-sided panels, gutters, margins, page bounds, infinite and full-bleed panels when recognizable | Whole PDF or test set produces a valid art-free editable project with one output page per PDF page; no questions during conversion; useful best-effort result on difficult pages. |
| 2 | Complex panel geometry: angled cuts, insets, overlaps, irregular straight-sided contours, implied panels, spreads and reading order | Preserve supported geometry; log the rest. Identify specific geometry primitives to add to Panel Foundry instead of forcing every page into a preset. |
| 3 | Balloon and caption mapping (empty bodies first), with positions, sizes, supported shapes/styles, tails, connectors, order, cross-border placement and sound effects when identifiable | Editable supported balloon structures, no hallucinated text; known unsupported cases logged. |
| 4 | Lettering extraction, embedded PDF text first and local OCR much later where needed | Correct editable text where recognized, positions, line breaks, relative size, bold/italic, alignment and capitalization. No requirement for exact fonts or hand-lettering. |
| 5 | Cheap structural analysis using mapped data | Panel counts/areas, recurring layouts, page rhythm, silent panels where lettering is known, balloon area/word density where data exists. Missing data is unknown, not zero. |
| 6 | Advanced optional analysis: shot size/angle and perspective reconstruction | Explore inexpensive methods for identifying shot choices and vanishing geometry; encode usable guides in Panel Foundry's existing shot and perspective models. Ambiguous/underdetermined data remains unknown. |

Phases 2–6 are staged enhancements, not blockers for shipping the panel-only MVP. Improvements to border shape, arbitrary contours and irregular balloons may flow back to Panel Foundry as separate issues; no requirement to trace such irregularities in MVP.

## Minimal local workflow

1. Choose PDF.
2. Choose reading direction if not known (default left-to-right; no page-by-page questions).
3. Map pages locally, showing progress and allowing cancellation.
4. Save a Panel Foundry project and concise mapping report.
5. Open the project in Panel Foundry to inspect, compare, and edit it.

Input errors such as encrypted/unreadable PDFs, unsupported document sizes, or I/O failures must be explicit; ambiguous panels are not fatal. Select reasonable bounds for memory, processing time, and raster resolution after a benchmark, rather than rendering an entire book at print resolution.

## Recognition pipeline (proposed)

- Read PDF geometry (page/crop boxes, rotations, vector paths, clipping) where available; PDF vectors may describe artwork rather than panel borders.
- Render only when necessary, at a bounded analysis resolution. Start with conventional thresholding, line detection, contour detection and gutter candidates; combine geometric evidence, avoid mistaking objects inside art for panels.
- Resolve candidates to supported editable structures, using detected geometry rather than closest preset alone. Infer a simple page region if evidence is insufficient; record uncertainty.
- Preserve observed geometry in page-normalized coordinates with explicit physical transforms via the shared contract. No silent aspect distortion or invented print bleed.
- Validate and serialize through the shared contract. Avoid a second file format, independent schema or UI-dependent conversion code.
- Retain compact diagnostics per page and feature; aggregate similar failures for backlog triage, not automatic issue creation.

## Compatibility and testing

The current app writes a ZIP with project.json (current BookProject version 4) and optional roughs. It accepts legacy plain JSON and ZIPs. Its page layout is constructed from presets/grids plus modifiers (moves, weights, cuts, insets, etc.), not an unrestricted independent contour model. #303 must establish how imported geometry and construction coexist without drift.

Test with synthetic/user-authorized fixtures: regular grids, asymmetric gutters, full-page borderless/bleed, inset, diagonal, overlap, rotated/mixed-size pages, scans and PDF vector pages, non-story pages, and a long book. Measure panel count, position/extent overlap, order, page-count preservation, compatibility round-trip, wall-clock time and peak memory. Use an imperfect but repeatable baseline rather than speculative accuracy/time targets. Check that exported packages contain no source art and that conversion has no network/model dependency.

## Backlog feedback loop

Classify each limitation: recognition, shared representation, rendering/editing, or unsupported source. Example: a clearly detected irregular balloon cannot be expressed by the existing balloon vocabulary → a Panel Foundry enhancement candidate. Prioritize by frequency, educational utility and implementation cost. Retain diagnostics locally, without artwork or automatically sending private source data to GitHub.

## Runtime decision and remaining technical decisions

- PM-01 selected Swift/Core Graphics after a measured comparison; see [runtime decision and benchmark](PANEL_MAPPER_RUNTIME.md). Packaging is still a PM-06 task.
- Determine contract migration/versioning, per-page geometry and handling of PDFs above the current page-count limit.
- Establish realistic throughput/accuracy baseline against supplied or synthetic test pages.
- Revisit whether a local analysis tab is warranted once the independent engine and handoff are demonstrated.


## Owner-approved recognition-accuracy milestone (M1A)

The working panel-only development candidate is not a student-ready product until the [M1A recognition accuracy gate](RECOGNITION_ACCURACY_MILESTONE.md) is passed. Establish a private, manually reviewed 20–30-page truth set and frozen development/holdout split; measure recognition vs ground truth separately from rendering/export drift. Improve adaptive resolution, borders/gutters, variable tiers and evidence scoring before balloon/lettering work. Recurring page layouts may provide weak evidence only, never override measurements. Confirm numeric targets before tuning after initial baseline; report unknowns and complex unsupported cases separately. No Creator modifications, no private book artifacts in Git, no silent fit or invented panels. #5 remains open until qualification and disconnected acceptance.
