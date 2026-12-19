# M1A — Recognition accuracy and release qualification

Owner decision: December 18, 2026. Tracking epic [#20](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/20), part of [roadmap #13](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/13). M1 established a development candidate that converts local PDFs into editable, art-free native projects. Repeatable accuracy on illustrated books is not yet established. M1A is now a required qualification milestone before student release and M2–M6 feature expansion. Start from the working M1 candidate; do not wait for #5 to close. #5 remains open for independent disconnected use and final release, coordinated with RA-08.

## Evidence motivating the milestone

The current engine can convert books and the gutter-first recovery improved ordinary grids. But a successful export, a plausible panel count, and a reader opening a native file are not measures of detection accuracy.

| Local authorized evaluation | Pages | Line limit reached | Substitute layout | Approximate margins | Ambiguous overlap |
|---|---:|---:|---:|---:|---:|
| Book A | 35 | 26 | 3 | 34 | 3 |
| Book B | 106 | 58 | 23 | 104 | 13 |

These are diagnostics, not annotated false-positive or miss counts. In particular, the canonical v4 renderer has book-wide margin constraints that can create representation error even when recognition is correct. Mixed-size fit is a separately reviewed fix (PR #19); it does not qualify detection.

## Work order

| Issue | Priority | Scope | Depends on |
|---|---|---|---|
| [RA-01 #21](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/21) | P0 | Local manually verified truth and baseline evaluator | Working M1 candidate |
| [RA-02 #22](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/22) | P1 | Bounded adaptive high-resolution recognition, scale-aware thresholds | RA-01 |
| [RA-03 #23](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/23) | P1 | Full-page border/gutter recognition, texture rejection and fair line budget | RA-01, RA-02 |
| [RA-04 #24](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/24) | P1 | Mixed-width and mixed-height tier/column topology | RA-01, RA-03 |
| [RA-05 #25](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/25) | P2 | Score competing evidence/hypotheses with calibrated uncertainty | RA-02–04 |
| [RA-06 #26](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/26) | P2 | Evaluate optional recurring-layout evidence within a book | RA-05 |
| [RA-07 #27](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/27) | P2 | Native export fidelity, actual rendered geometry and representation gaps | RA-01, RA-04 |
| [RA-08 #28](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/28) | P0 gate | Frozen candidate, independent holdout evaluation, offline and owner sign-off | RA-01–07, #5 offline handoff |

RA-06 is a bounded experiment: if it offers no measured benefit, document that and do not ship it. RA-07 may proceed independently after its dependencies. Do not force page presets to make counts look better. Broader angled, inset, overlap and irregular contour support remains #6 after M1A. Do not change the shared contract or Creator without a separate upstream issue and explicit approval.

## Benchmark design (RA-01)

1. Create a private local truth set of 20–30 representative pages across the authorized books. Choose clean ordinary grids, dense-art grids, unequal tiers and columns, interrupted borders, borderless/full-bleed, inset/overlap/irregular, non-story and rotated examples. Select strata and scope labels before evaluation; explicit ambiguity is a valid label, not an excuse to omit a miss.
2. Annotate displayed PDF coordinates normalized independently on x/y, source page index, ordered true panel IDs/polygons, border presence and trim contact independently, role if known, and ambiguity. Keep author/reviewer confirmation and disagreements in local truth, with source dimensions/hashes/version privately retained. Do not edit the source PDF. Use a developer-only comparison workflow, not a competing product editor.
3. Reserve at least one-third as held-out evaluation, stratifying when possible and preventing nearly identical layout templates from leaking across development/holdout. Freeze the split and candidate commit. Development pages guide changes; held-out truth is not used to tune confidence thresholds or layout hypotheses. Additional independent books are desirable later.
4. Record a pre-improvement baseline on the frozen corpus. Separately compare detector observations vs truth in source coordinates and canonical rendered geometry vs observations in the destination coordinate space (account for explicitly reported fit transforms). Also compare final rendered geometry vs transformed truth when possible. A mapping failure is not a detection miss; report both.
5. Measure runtime and memory separately from accuracy, including page-level p50/p95, whole-book wall time, peak RSS and any retry count. Record hardware and configuration. Preserve synthetic clean and adversarial suites as the regression gate.

Use the gitignored `out/recognition-acceptance/` directory for real annotations, thumbnails, review materials, source document hashes/paths and book-specific outputs. All remain local. Only original synthetic fixtures, evaluator code and anonymized aggregate evidence enter Git. No cloud processing. No source artwork embedded in project output.

## Proposed acceptance targets

These numbers are proposed initial goals, not achieved metrics or guarantees. Confirm them with the owner after the baseline and before tuning. Do not lower thresholds after seeing a held-out result. If data is insufficient to claim generalization, say so and expand the benchmark.

| Metric | Provisional acceptance |
|---|---|
| PDF page count and original sequence | 100% |
| Ordinary unambiguous framed-panel precision and recall | Both ≥95%, one-to-one matching at IoU ≥0.50 |
| Ordinary unambiguous pages with exact panel count **and** reading order | ≥90% |
| Matched ordinary panel geometry IoU | Median ≥0.90; 10th percentile ≥0.80 |
| Complex/ambiguous strata | Report precision, recall, count, order, unsupported and unknown honestly; no blanket guarantee or post-hoc exclusion |
| Synthetic rectilinear geometry | Existing exact count/order and IoU ≥0.95 gate; no regressions |
| Export fidelity | Report fallback counts, detector-to-rendered edge/margin/gutter error and actual save/reopen; reduce avoidable drift, no silent unsupported geometry |
| Runtime/resources | Establish performance budget from baseline; compare whole-book and per-page metrics, bounded memory and cancellation |
| Privacy/format | Valid native art-free archive, all source page indices, unchanged source, local and independently disconnected operation |

Precision = matched predictions / all predictions. Recall = matched truth panels / all truth panels. Use deterministic one-to-one assignments, with unmatched panels counted in numerator/denominator appropriately; overlap scores alone cannot hide misses or spurious panels. Report both ordinary and all annotated evaluable strata, samples per stratum, and explicitly indeterminate cases. Order scores should not reward a wrong panel count. Quote no real-book accuracy claim until annotation and evaluation exist.

## Release decision

RA-08 freezes the candidate and reports baseline-to-candidate changes on independent held-out data plus passed synthetic/interop/package suites and physical offline/editor handoff verification. Owner confirms the gate and reviews representative failures. If it fails, retain development-candidate status; create a fresh holdout for any new round of tuning. Student release and balloons, lettering, educational statistics and shot/perspective analysis wait. No public distribution qualification is implied just by passing a local recognition benchmark.
