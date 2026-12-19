# RA-01 — Private recognition benchmark

This is a developer qualification workflow, not a feature of the distributed application. No source PDFs, source images, private annotations, document hashes, page-level reports, or book identifiers belong in Git. All generated files go inside ignored `out/recognition-acceptance/`. Do not distribute the source-only review page: it includes private annotations and refers to local source rasters.

## Review and freeze

1. Choose 20–30 pages covering the milestone strata using source pages alone, **before** generating candidate predictions. Set at least one-third aside as holdout; keep recurring templates together when possible. Record selection rationale, including absent strata. A frozen selection retains IDs, source hashes, page indices, physical displayed dimensions, rotation, strata, scope and split.
2. Build the source-only raster helper (macOS):
   ```sh
   mkdir -p out/recognition-acceptance
   swiftc -O -o /tmp/mapper-review panel-mapper/native/PDFIngestion.swift panel-mapper/bench/ReviewRaster.swift
   /tmp/mapper-review /path/to/authorized.pdf out/recognition-acceptance/A 1 2 3
   ```
   Repeat for chosen documents and selected page numbers. Source file is read only. Metadata JSON supplies exact displayed dimensions and rotation. Compute the file SHA-256 locally.
3. Create the private manifest in that directory. Schema: `{version:1, selectionNote, documents:[{id,pdf,sha256,pageCount,direction,pages:[{page,widthPt,heightPt,rotation,split,stratum,scope,role,review,geometry,panels,notes}]}]}`. Paths are relative to the manifest. Use `development` or `holdout`; `ordinary`, `complex`, or `non-story`; `draft` or `verified`; `annotated` or `indeterminate`. Each panel is `{id,order,polygon:[[x,y],...],border:true|false|null,trimEdges:[... ]|null}`. Coordinates are displayed, trim normalized, top-left origin; one simple polygon per panel. Null means unknown, distinct from no border or no trim contact. An indeterminate page has no polygons and a reason; it remains in the denominator of selected-page coverage, not a zero-panel truth. A non-story role with known zero narrative panels may be annotated empty.
4. `npm run mapper:accuracy-review -- out/recognition-acceptance/manifest-draft.json`: open the resulting `review.html` locally in your browser. It shows only source images and manual draft polygons, not predictions. Correct rectangles/polygons, reading order, border and trim, role, and notes. Confirm each page with reviewer identity. Download `manifest-reviewed.json` and move it into the same private directory (keep the draft unchanged). Review tool is a simple local annotation aid: delete/redraw wrong polygons; no automatic snapping, autosave or detector-assisted corrections. Download periodically. If an existing review.html is present it will not overwrite; move it aside before regenerating.
5. A baseline captured before any detector changes may be rescored against subsequently confirmed truth using the capture, as long as the selection hash, revision and source hashes match. Reviewers must not see predictions while correcting truth. Do not tune on holdout truth or per-page holdout results; keep captures and reports private.

## Baseline and candidate capture

```sh
export PANEL_FOUNDRY_CHECKOUT="/path/to/pinned/Comic Panel Creator"
npm run mapper:accuracy -- out/recognition-acceptance/manifest-draft.json out/recognition-acceptance/baseline-run FULL_CANDIDATE_SHA
# Recompute scores without rerunning the frozen candidate:
npm run mapper:accuracy -- out/recognition-acceptance/manifest-reviewed.json out/recognition-acceptance/reviewed-run FULL_CANDIDATE_SHA out/recognition-acceptance/baseline-run/capture.json
```

Use a new output directory each time. The revision is supplied by the developer; the tool records source fingerprints as an additional check (not a Git checkout attestation). It verifies source hashes, expected sequence/dimensions, and runs the production recognizer on **whole books** to retain correct book-wide export margins and dominant trim. The pinned adapter exports and validates the native archive in memory. Measurements are from the canonical renderer, not logical grid bounds. Fit uses the same dominant physical trim rules as the adapter.

The scorer uses actual simple polygon intersection and deterministic one-to-one maximum-cardinality, maximum-total-IoU matching at 0.50. Exact order requires exact count and all matches in sequence. Missing and excess panels affect recall/precision. Matched overlap percentiles, edge/margin deviation, closest-adjacent gutter deviation and missing gutters are separate. Border/trim accuracy uses known matched truth only; rendered style comparison is not yet implemented. Migration to multi-polygon native geometry requires an evaluator extension; current canonical export asserts one rectangle per panel. Blank editor placeholders are excluded from detector-to-rendered mapping fidelity, but a rendered placeholder on a truth page is scored as a prediction. Retry count is unavailable in the existing probe (null); runtime includes per-page recognition and whole native scan, excluding contract compilation and export. No independent physical save/reopen check is implied.

## Initial pre-improvement capture (anonymized)

- Candidate: main `918701b995a8ec368fc8bad7fa4e9a2ab8e54181`; Apple M2 Max, arm64.
- Two local full-book runs, 141 source pages retained; 24 selected, 14 development and 10 holdout. Initial thumbnail draft had 17 annotated pages and seven pending. A subsequent visual source-only pass at full raster size annotated all 24 pages (123 layout regions), including a full-bleed cover region, and confirmed that two selected pages carry 180° PDF rotation. Draft selection labels are unchanged, including two mislabeled geometry strata; the source review notes record these disagreements. This is a second pass by the same assistant, not independent human or owner verification. The sample lacks a confirmed irregular narrative polygon and a confirmed borderless narrative panel; synthetic fixtures still cover additional rotation and geometry cases. Two books alone are insufficient for broad generalization.
- Native scan/recognition took approximately 1.8–2.4 seconds per book. Page p50 23–44 ms, p95 31–150 ms; peak RSS 38–65 MiB. Single run, not a performance guarantee.
- 84 pages reached raster line limit; 26 substitute native layouts; 7 unframed inferences. These are diagnostic counts, not detector errors.
- Detector-to-rendered comparison: 585 recognition panels, 505 one-to-one matches at IoU 0.50, matched median IoU 0.9245 and p10 0.7728. Native count preserved, geometry can still drift; this measures export fidelity to **observations**, not recognition accuracy.
- The second source-only pass rescored the unchanged frozen capture. On 11 ordinary development pages (assistant-reviewed, pending owner acceptance): detector precision 98.2%, recall 93.2%, exact count/order 81.8%, matched median/p10 IoU 0.984/0.973. Canonical rendered IoU median/p10 0.902/0.745. These are provisional, small-sample development metrics, not generalization or release claims. Holdout details and scores remain private and are not used for tuning.
- Owner acceptance of review and proposed targets remains open; #21 cannot close until those gates are met.

No production detector, shared contract, or Creator code changes are part of RA-01.
