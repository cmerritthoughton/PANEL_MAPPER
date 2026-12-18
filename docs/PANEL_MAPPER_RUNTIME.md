# Panel Mapper · local-runtime decision and baseline

PM-01 / [#304](https://github.com/cmerritthoughton/COMIC_FOUNDRY/issues/304), December 18, 2026. Companion to [PROJECT_FILE_SPEC.md](../contract/PROJECT_FILE_SPEC.md) and [PANEL_MAPPER_ROADMAP.md](PANEL_MAPPER_ROADMAP.md).

## Decision

**First release: a separate macOS companion, native Swift + system Core Graphics, conventional geometry and grayscale pixel analysis, with the existing TypeScript shared project contract.** Start with direct `CGPDFDocument` / `CGPDFPage`; use `CGPDFScanner` to retrieve useful vector evidence; rasterize one page at bounded resolution when vector evidence is insufficient. Use PDFKit later for text-related capabilities only if needed.

Do not ship Python, OpenCV, a hosted model, OCR or a second project writer for the MVP. The existing Mac app establishes a WebKit packaging pattern. Keep the native engine independent of presentation and return normalized structured geometry over a local process/bridge interface. Development CLI can invoke the shared TypeScript adapter with Node; a student-facing app must bundle the adapter (e.g. reuse the existing local WKWebView JS build/bridge) and not assume the student has Node, Xcode, Python or internet access. PM-04 must demonstrate the shared writer in that packaging arrangement; PM-06 owns app packaging, signing and installation. Do not encode Apple-specific types in the interchange model. Cross-platform distribution is a later decision, not a claimed MVP capability.

### Evaluated options

| Option | Assessment | Decision |
| --- | --- | --- |
| Direct Core Graphics | Native macOS decoder, crop/rotation and content-stream callbacks, same raster path used in measured comparison; smallest measured memory | **Select** |
| PDFKit → Core Graphics pageRef | Installed native alternative, useful PDF object/text abstractions; measured wrapper had greater RSS and slower page-open access, raster performance similar | Reserve for later text work |
| PDF.js | Apache-2.0; portable JS contender; not installed or benchmarked in this workspace; browser/canvas packaging needs separate evaluation | Reconsider if Windows/browser deployment becomes important |
| OpenCV | Apache-2.0 from 4.5.0 onward; not a PDF decoder, not installed or benchmarked; useful if simple image algorithms prove insufficient | Do not add dependency yet |
| Python PDF/vision stack | Required modules absent from the system Python; extra runtime, dependency and license review for any chosen wheels | Not necessary for first release |

Native frameworks come with macOS; link them, do not bundle copies of Apple's system frameworks. Building with Swift/Xcode is a developer requirement, not a required panel-mapping student install. Distribution/signing and bundled third-party notices (if any are introduced) remain PM-06 tasks. This comparison is a technical/packaging decision, not legal clearance for every future dependency.

References: [Apple CGPDFDocument](https://developer.apple.com/documentation/coregraphics/cgpdfdocument), [CGPDFPage](https://developer.apple.com/documentation/coregraphics/cgpdfpage), [CGPDFScanner](https://developer.apple.com/documentation/coregraphics/cgpdfscanner), [PDFKit PDFDocument.pageCount](https://developer.apple.com/documentation/pdfkit/pdfdocument/pagecount), [PDF.js license](https://github.com/mozilla/pdf.js/blob/master/LICENSE), [OpenCV license](https://opencv.org/license/).

## Reproducible corpus

Run from repository root:

```sh
npm run mapper:fixtures -- /tmp/mapper-fixtures --stress
npm run mapper:benchmark -- /tmp/mapper-benchmark --stress
node --test tests/panelMapperBenchmark.test.mjs
```

No network, sample downloads or source comic art. The generator uses the project's existing PDF writer and Node zlib. It emits vector operators or a grayscale image XObject for the same original geometries (a synthetic scanned-style variant, not a real scan). Stress fixtures repeat the templates/streams intentionally. The native benchmark compiles a small Swift probe in the output directory and writes `report.json`; generated PDFs, compiled probe and transient measurement output are not committed.

| Document | Pages | Purpose |
| --- | ---: | --- |
| vector.pdf | 14 | 1/2/3 tiers, 4/6/9-panel grids, staggered panels, unequal gutters, infinite, bleed, cover, blank, ad and internal art |
| raster.pdf | 14 | Matched raster forms |
| special-vector.pdf | 3 | 90° rotated nonzero CropBox, wide spread, different physical page size |
| special-raster.pdf | 3 | Same special geometry with raster content |
| stress-vector.pdf | 250 | Repeated vector cases; generated with --stress |
| stress-raster.pdf | 250 | Repeated raster cases; generated with --stress |

`manifest.json` includes exact document/page count, 1-based source page number, page identity and source role, displayed CropBox dimensions in PDF points, rotation, crop offset, panel identity/order, expected normalized polygons and border/bleed flags. A truly blank page has an explicit unframed analysis placeholder, not a detected story panel. The source cover role must map to a supported destination role (e.g. editorial) at PM-04; it is not added to v4 enums. The source convention is I5's **rotated CropBox, top-left, x/y normalized independently**; the special document preflights as unsupported mixed trim sizes in the existing v4 editor and should never be silently resized. A homogeneous wide PDF page is a single wide logical page.

The probes do not receive the truth manifest. The runner reads truth only after decoding and scores results. Unit tests verify page counts / PDF page objects, raster image versus vector operators, truth flags and coordinate normalization, matching behavior, deterministic fixtures, and the shared contract preflight.

## Baseline measurement

Measured December 18, 2026: Apple M2 Max, arm64, 12 logical CPUs, 64 GiB RAM, macOS 15.7.3, Swift 6.2.4. Full compact baseline: [panel-mapper/bench/baseline-2026-12-18.json](../panel-mapper/bench/baseline-2026-12-18.json). These are local prototype numbers, not an SLA.

Two decoder paths open the same input, then use the same Core Graphics page reference, content scanner or grayscale render. This isolates direct decoder vs PDFKit wrapper overhead; it is not a comparison of independent underlying PDF engines. Metadata, vector and raster runs on each short document use three independent process executions (nearest-rank page timing percentiles); each matching 250-page stress mode uses one execution per decoder. Open time is recorded separately. Peak RSS is Darwin process high-water RSS in MiB, including framework, document and stored metadata/candidates, not just image buffers. Raster probe caps the long edge at 1,000 pixels, one page at a time; vector probe measures stroked axis-aligned rectangle operators only. No statements about colored/scanned, degraded, overlapping or hand-lettered professional work should be drawn from these results.

| Input / analysis mode | Decoder | p50 ms/page | p95 ms/page | Peak RSS MiB |
| --- | --- | ---: | ---: | ---: |
| 14 vector / vector | Core Graphics | 0.008 | 0.042 | 4.4 |
| 14 vector / vector | PDFKit | 0.011 | 0.054 | 7.8 |
| 14 raster / raster | Core Graphics | 2.233 | 3.645 | 15.0 |
| 14 raster / raster | PDFKit | 2.255 | 2.444 | 17.6 |
| 250 vector / vector | Core Graphics | 0.006 | 0.008 | 5.2 |
| 250 vector / vector | PDFKit | 0.015 | 0.020 | 8.4 |
| 250 raster / raster | Core Graphics | 2.304 | 3.502 | 23.6 |
| 250 raster / raster | PDFKit | 2.298 | 2.921 | 30.5 |

The selected direct path has lower measured memory at both scales; PDFKit's slightly faster raster p95 on this small run does not establish a reliable performance advantage. The direct vector path is dramatically cheaper than raster even on vector inputs. Repeated image XObjects and vector streams make the stress memory/time measurements optimistic for actual graphic novels. The native probe uses page metadata and an in-memory result list; it neither produces a Panel Foundry project nor exercises the full application runtime.

### Correctness measurements

All 28 benchmark rows preserve exact page count and measured displayed dimensions/rotation in the sample documents (including every 250-page run). Geometry metrics are one-to-one greedy matching with IoU ≥ 0.5; unmatched candidates are false positives and unmatched truth regions are misses. Mean IoU and edge-error statistics are for matched bounds only, not all panels. Edge error is the largest absolute left/right/top/bottom error in normalized page fractions. Precision/recall measure candidate regions, not correct border/bleed inference.

| Core Graphics input / mode | Exact panel count pages | Precision | Recall | Matched mean IoU | p95 max edge error |
| --- | ---: | ---: | ---: | ---: | ---: |
| Vector / vector | 13/14 | 97.7% | 100% | 0.9932 | <0.00001 |
| Vector / raster fallback | 13/14 | 97.7% | 100% | 0.9797 | 0.00229 |
| Raster / vector only | 5/14 | 35.7% | 11.6% | 0.8822 | See JSON |
| Raster / raster | 13/14 | 97.7% | 100% | 0.9814 | 0.00257 |
| Special vector / vector | 3/3 | 100% | 100% | 1.0000 | <0.00001 |
| Special raster / raster | 3/3 | 100% | 100% | 0.9882 | 0.00333 |
| Stress vector / vector | 233/250 | 97.8% | 100% | 0.9931 | <0.00001 |
| Stress raster / raster | 233/250 | 97.8% | 100% | 0.9813 | 0.00257 |

**Critical limitations:** both baselines falsely classify the deliberately placed internal artwork-like rectangle as a panel (5 found instead of 4). The rotated case yields the correct geometry but the visual top-to-bottom ordering differs from the original sequence encoded in truth; exact order succeeds on only 2/3 special pages. The unframed full-page fallback matches blank/cover/bleed bounds as a candidate, and can pass the loose IoU threshold against an inset infinite panel, so its recall does **not** mean it recognized infinite panels or full bleed correctly. The vector scanner has no arbitrary transform stack, nested XObject or clipping interpreter. Raster line pairing assumes visible nearly continuous straight borders; no degraded scan or complex occlusion validation. This is baseline code, not the production algorithm.

## Dependencies and next steps

- **PM-02 / PANEL_MAPPER #1:** Native decoder page iteration, page-box/rotation transforms, explicit errors/security bounds, conditional raster fallback and resource cancellation. Extend fixture variants with malformed, encrypted, transformed and clipped content; verify source dimensions against I5.
- **PM-03 / PANEL_MAPPER #2:** Replace probe-quality candidate rules with evidence fusion including gutter/adjacency/context checks. Retain internal-art false positive as a regression; establish controlled clean geometric target, separate border/bleed/order metrics from region overlap. Real-book pilot only with user-authorized files, locally.
- **PM-04 / PANEL_MAPPER #3:** Convert observations to I5-native geometry and verify actual renderer. Preserve every page of supported source documents; document unsupported mixed formats and >400 pages.
- **PM-05 / PANEL_MAPPER #4:** Re-run stress after full conversion, report end-to-end wall time and memory on varied authorized documents before making throughput claims.
- **PM-06 / PANEL_MAPPER #5:** Minimal macOS packaging and offline handoff, no external student runtime dependency.

Acceptance of PM-01 is limited to original fixture generator, repeatable measurements and a documented stack decision. No detection engine or user application is shipped by this issue.
