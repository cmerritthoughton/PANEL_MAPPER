# PM-03 — Rectilinear panel recognition

Issue [#2](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/2). Merged in PR #15. It consumes the PM-02 decoder; output is compact recognition observations, **not a second editable file format**.

## Recognition boundary

```swift
try LocalPDFDecoder.forEachPage(at: localPDFURL, cancelled: isCancelled) { page in
    let result = try PanelRecognizer.recognize(page, direction: .ltr, cancelled: isCancelled)
    // Pass result to the PM-04 shared project adapter.
}
```

The pipeline is deterministic:

1. Extract explicitly closed single-subpath, straight axis-aligned vector rectangles whose stroke is within visible trim. Retain actual transformed corners; avoid bounding arbitrary path/curve control points. Ingestion records whether path structure is eligible. Uncertain/clipped vectors do not independently become measured panels.
2. If vector evidence is incomplete, mixed, absent or contains nonrectangular paths, render a bounded grayscale page and find thin horizontal dark runs plus continuous vertical sides. Match opposite boundaries, rejecting pairs that cross interruptions in a gutter. This is a four-side contour approximation, not generalized contour recognition.
3. Merge close matches (prefer original vector geometry when corroborated), reject duplicates, suppress nested artwork-like rectangles or enclosing decorative frames where plausible, flag unresolved overlaps. True insets and overlapping panels are intentionally deferred.
4. Derive outer margins from the observed union. Estimate local horizontal/vertical gutter widths and spans for unobstructed neighboring panels. No regularization to a preset.
5. Infer reading order by recursive complete horizontal gutter cuts, then complete vertical cuts with LTR/RTL direction; use stable top/down ordering and a diagnostic when neither provides a clear cut. Order is on the displayed, rotated page; PDF drawing operation order does not define reading order.
6. Return one observation for every source page. Compact output includes physical page dimensions, source index, rotation, direction, ordered page-local IDs, normalized box, measured/inferred geometry, vector/raster/combined/fallback evidence, border presence/status, edge contact/status, margins, local gutters, and diagnostic codes. IDs are deterministic for the same recognition input and chosen direction; final contract IDs/roles are PM-04's responsibility.

## Uncertainty and bleed

A blank-looking render with no pixels below the threshold is reported as a blank page observation with zero panels; this is not evidence of an authored blank role, and very light or white-on-white marks may be missed. Retain its source page index. Other pages with no defensible rectilinear panel yield a single inferred unframed full-page region, without inventing a border.

Border visibility and edge reach are independent. A measured frame may contact trim; borderless content may or may not contact edges. `trimEdges` records measured geometrical edge reach on framed observations, or **inferred visible ink contact** on unframed observations; the latter is not a measured panel boundary. `bleedStatus` describes the certainty of this contact (measured, inferred, unknown), not physical printer bleed beyond the crop. The original synthetic infinite, full-bleed and cover pages deliberately contain observationally identical diagonal art, so none can faithfully establish edge reach. An additional genuine edge-contact fixture covers borderless ink reaching the trim as well as a framed trim-contact case. No source art, pixels, guessed print bleed, or invented story content is exported.

## Bounds and limitations

The native raster allocation is limited by PM-02 (default max edge 1000 px). The recognizer bounds working line lists at 256, candidate lists at 512, and selected panels at 128; enclosing-frame pair checks inspect up to 32 largest contained candidates. Cancellation is checked during pixel-row and line-pair iteration and between stages. Dense clutter is flagged, not exhaustively searched. The application-owned limits are not a hard guarantee about Core Graphics decoding latency or memory. No external dependencies beyond the native decoder; test tooling is not a distribution requirement.

Detection remains heuristic. Large rectangles inside artwork, thin/damaged borders, touching/gutterless, colored/light frames, nested XObjects, hidden/occluded vector strokes, multiple genuine insets, and irregular or overlapping panels can be mistaken for panels or missed. The detector does not interpret arbitrary clipping, PDF paint color/opacity, or reconstruct irregular shapes. Geometry marked measured means a rectangular boundary was measured, not certainty that its semantic role is a panel. An outer rectangular frame containing significant separate rectangles may be suppressed even if it was intended as a real panel; nested/overlap diagnostics facilitate later improvement. Reading order for complex layouts is provisional. No automatic role identification (cover, ads, credits) or text detection. Mixed physical sizes remain inspectable but shared v4 export is restricted. Do not claim real-book recognition or editor handoff until authorized corpus and PM-04/06 acceptance.

## Tests and production benchmark

```sh
npm test
PANEL_FOUNDRY_CHECKOUT="/path/to/matching/Comic Panel Creator" npm run test:interop
npm run mapper:recognition -- /tmp/panel-mapper-recognition --stress
```

Original decoder benchmark remains separate. The production recognizer benchmark compiles the native code and runs locally on all six synthetic corpus documents; it reports exact page dimensions/order, clean-panel count and reading order, one-to-one precision/recall, minimum/mean IoU, normalized edge error, recognition-only p50/p95 timings, full processing wall time, and peak process RSS. Ambiguous unframed pages and blank pages are counted separately, **not** scored as clean panel detections. Stress documents repeat the same synthetic templates and are not equivalent to varied illustrated books.

Development Mac, measured December 18, 2026; raw results: [recognition-baseline-2026-12-18.json](../panel-mapper/bench/recognition-baseline-2026-12-18.json).

| Input | Pages | Clean framed count/order correct | Minimum IoU | p95 recognition ms/page | Peak RSS MiB |
| --- | ---: | ---: | ---: | ---: | ---: |
| Vector | 14 | 10/10 | 1.0000 | 2.22 | 6.55 |
| Raster | 14 | 10/10 | 0.9813 | 3.99 | 15.14 |
| Special vector | 3 | 3/3 | 1.0000 | 0.04 | 4.70 |
| Special raster | 3 | 3/3 | 0.9902 | 4.05 | 8.19 |
| Stress vector | 250 | 178/178 | 1.0000 | 0.71 | 9.33 |
| Stress raster | 250 | 178/178 | 0.9813 | 2.50 | 27.92 |

All 534 source pages retained with exact dimensions; all 382 framed synthetic pages have exact count and displayed LTR order, with 1,496 one-to-one matched panels and zero clean-case false positives/misses. RTL tests on the four nonstress documents also pass; asymmetric margins/gutters, internal rectangle suppression, blank/unframed classification, original ambiguous cases, independently drawn genuine trim contact, transformed/closed/clipped/curved paths, complexity limits, cancellation, and deterministic output have dedicated assertions. Existing and native recognition suites: 14 tests passed; pinned upstream interoperability: 1 passed. No Creator modifications and no claim of actual editor import.

## M1 recognition correction — gutter-first recovery

The owner identified missed two-column, four-row grids on the representative illustrated PDF. The original raster detector accumulated line segments from the top of the page; dense internal artwork filled its 256-line budget before later rows could be inspected. That budget remains bounded, but an independent gutter partition now examines the complete raster. It finds a framed interior near quiet outer margins, measures paired dark frame strokes separated by pale channels, tests grid intersections across the whole interior, and recursively splits varying tiers where necessary. Each terminal cell must have all four supported sides; an aligned complete grid takes precedence over further internal art splits. On dense repeated line texture, fully white channels flanked by strong strokes are preferred. No fixed 2×4 preset or regular spacing is assumed. Strong corroborating vector evidence and matching existing rectangle detections are retained. The recovery is explicitly diagnosed; uncertain and unframed pages still use the original path.

Independent synthetic dense-art fixtures (narrow gutters, internal boxes, dozens of horizontal/diagonal lines per frame), tested in both reading directions, detect 8, 6, 12 and 6 panels respectively; worst LTR matched IoU 0.9750. The packaged writer preserves the exact native 2×4, 2×3 and 3×4 topologies, not simply equal counts. Original synthetic clean geometry, source ordering, privacy, failure, cancellation and export tests still pass.

Owner-authorized local illustrated-document comparison (35 pages, no manual truth annotation): five consecutive pages previously mapped as 2–3 panels now export as actual 2×4 editable grids; next two previously mapped as 3 panels each now export as 2×3. Partition recovery occurred on 28 pages. Layout fallback dropped from 22 to 3 pages, source pages retained 35/35, recovered errors 0. Total proposed panels increased from 101 to 196, which is **not** a validated true panel count. Source unchanged, output contains only native project and README; no book material in Git. The book is still not accuracy-qualified: global margins lead to roughly 0.051–0.054 normalized edge discrepancies on the seven audited grid topologies and complex/mixed/inset pages need review. This is a targeted standard-grid correction, not completion of all PM-07 features.

Final packaged book conversion about 1.92 s / 84.83 MiB peak RSS in headless package mode; 250-page synthetic raster package test about 3.48 s / 47.58 MiB (additional structural scan costs time). 15 regular tests and 6 interoperability tests passed; package test rerun with dense exported-grid assertions passed. Development package built in a separate output directory; no changes to Creator.
