# RA-02 — Bounded adaptive analysis resolution

Issue [#22](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/22), M1A. Baseline tooling merged in PR #30. Owner instructed proceeding after the baseline discussion; the proposed M1A acceptance thresholds are retained unchanged for development. This is not independent human annotation or release sign-off. Issue #21's explicit target confirmation remains to be recorded.

## Decision

Rasterizing at a larger pixel count is not uniformly beneficial. The original effective resolution is one pixel per displayed PDF point, limited to a 1,000-pixel long edge. Compare that actual raster with 1.5× and 2× physical supersampling (up to 1,500/2,000 pixels; absolute decoder cap 2,048). Rendering uses the base PDF transform and then the bitmap-context scale: Core Graphics' drawing transform alone can center a smaller page in a larger destination. This keeps rotations, crop offsets and normalized geometry invariant. Scale absolute pixel search widths, tolerances, gap bands and minimum thresholds relative to the original raster, retaining relative thresholds and intensity tests. The fixed 2× variant is developer-only, not a third production pass.

Production begins at the previous 1× resolution. Retry once at 1.5× only when a recovered framed gutter partition includes mixed spans: one region borders multiple smaller adjacent regions. Do not retry regular grids merely because texture exhausted the rectangle line limit. The higher-resolution result must itself be a recovered partition. Associate each new cell uniquely with a baseline parent, require each original region to be accounted for, and accept only single-axis subdivisions preserving the parent's outer span/area whose gutter continues an independently observed adjacent baseline gutter. Preserve other baseline cells; do not promote unrelated internal-art rectangles or replace the entire page with the larger raster's result. Recompute order and gutters using the existing pipeline. A retry failure retains the baseline unless cancelled; diagnostics report attempt, accepted or retained. Cancellation is checked within axis profile scans, between passes and after retry. One raster allocation at a time; no source images persisted by the recognizer. The decoder still scans PDF metadata/vector streams one page at a time.

An initial looser refinement policy falsely added a panel in the dense-variable-tier synthetic fixture. The corroborating-neighbor rule and selective per-parent adoption prevent that regression while retaining the measured benefit. This is a conservative structural hypothesis, not a general guarantee that a continuing gutter defines a panel.

## Fixed development experiment

```sh
npm run mapper:resolution -- out/recognition-acceptance/manifest-source-reviewed.json out/recognition-acceptance/new-resolution-run baseline scale150 scale200 adaptive
```

The developer probe supports explicit resolution and selected page indices; the runner analyzes only 14 development pages (11 ordinary). It does not render or evaluate the 10 reserved holdout pages, although the decoder visits source PDF metadata/vector streams sequentially. No book names, page indices, source hashes, annotations or predictions are committed. Local experiment reports record actual pass pixel sizes, separate per-page timing, combined scan/recognition time and peak process RSS. Old RA-01 captures remain rescored with retry count unknown; new captures report actual additional raster passes. Baseline detector scores reproduced exactly, confirming the 1× geometry convention is unchanged.

Single final execution on Apple M2 Max, arm64; assistant-reviewed truth, not independently human-verified. IoU = intersection over union; exact topology means count and reading order both match. All percentages are development-set observations, not held-out or release accuracy.

| Mode | Ordinary precision / recall | Ordinary exact topology | Ordinary matched IoU median / p10 | All precision / recall | All exact topology | All matched IoU median / p10 |
| --- | --- | --- | --- | --- | --- | --- |
| 1× baseline | 98.2% / 93.2% | 81.8% | .984 / .973 | 90.8% / 79.7% | 64.3% | .983 / .972 |
| Fixed 1.5× | 98.2% / 91.5% | 72.7% | .985 / .973 | 89.6% / 81.1% | 57.1% | .985 / .971 |
| Fixed 2× | 98.2% / 91.5% | 72.7% | .985 / .972 | 90.9% / 81.1% | 57.1% | .985 / .970 |
| Adaptive 1× → 1.5× | 98.2% / 93.2% | 81.8% | .984 / .973 | 92.4% / 82.4% | 64.3% | .984 / .972 |

| Mode | TP / FP / FN (all) | Recognition p50 / p95 | Total selected scan/recognition | Peak RSS | Raster passes | Max pixel count |
| --- | --- | --- | --- | --- | --- | --- |
| 1× | 59 / 6 / 15 | 28 / 152 ms | 654 ms | 37.8 MiB | 14 | 466,722 |
| 1.5× | 60 / 7 / 14 | 55 / 173 ms | 1,154 ms | 40.6 MiB | 14 | 1,050,705 |
| 2× | 60 / 6 / 14 | 105 / 233 ms | 1,899 ms | 56.1 MiB | 14 | 1,866,888 |
| Adaptive | 61 / 5 / 13 | 57 / 184 ms | 1,075 ms | 37.0 MiB | 20 | 1,050,705 |

Six adaptive retries; one accepted refinement improved matches by two and eliminated one false positive. Five retained the baseline. No improvement to ordinary-page recall, exact topology or export representation yet. Higher fixed resolution loses an ordinary match and worsens exact topology; do not ship fixed high-resolution mode. Values vary across runs; no promise that another book will improve. RA-03 full-page border/gutter analysis and RA-04 mixed topology remain the primary opportunities. No holdout score used for tuning, and the remaining M1A gates still apply.

## Deliverable and validation

- 22/22 general/native tests, including explicit real pixel dimensions at each scale, displayed rotation/crop position, unchanged uniform grids, selected-page validation, cancellation, synthetic corroborated/unrelated cut and missing-cell cases.
- 7/7 interop/package tests, including 250-page stress conversion and exact dense grid topology; no changes to the shared contract or Creator.
- Separate ad-hoc signed local macOS app build 0.1.0 (2) at ignored `dist/recognition-ra02/Panel Mapper.app`, with ZIP alongside; prior packages left intact. Actual package smoke converted four original synthetic dense-grid pages to counts 8, 6, 12, 6, with no recovered pages and only project.json/README.txt in archive. No manual graphical real-book handoff or offline release qualification claimed.

This is a test candidate, not student release.
