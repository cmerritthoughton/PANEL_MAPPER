# PM-04 · Editable project export

Issue [#3](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/3). Merged in PR #16; graphical editor acceptance remains open, not a released converter.

## Design

The producer consumes PM-03's ordered observations, not a PDF or raster buffer. The adapter uses the canonical v4 format, editable tiling, gutter layout, renderer, strict producer validation and archive writer from the exact COMIC_FOUNDRY revision in contract/upstream.json. The executable dependency manifest contains hashes of all 29 upstream modules in the actual bundle closure, verified against that revision. Build-time esbuild comes from the developer's pinned Creator checkout; the generated browser bundle contains no application UI, Node imports, source pages or network service dependencies.

- One native plan per source page; preserve displayed trim in PDF points converted to inches, reading direction and page order. Mixed trim sizes are fatal in strict v4 export. The owner-approved Mapper fit mode below explicitly normalizes disparate source trims before using the unchanged canonical writer.
- Estimate book-wide physical safe and spine margins from measured framed pages, excluding trim contacts and uncertain placeholders. Safe margin minimizes squared normalized discrepancies; the spine uses the median. Measure actual differences afterward.
- Infer logical grid edges from observed neighboring panel edges and gap widths. Construct native editable tilings, including staggered seams and custom gutter widths. Compare absolute and field-relative constructions using the actual renderer; choose the smaller maximum edge error.
- If no valid complete tiling exists, preserve panel count with an apportioned editable grid and explicit approximation warning rather than inventing new geometry or silently dropping a panel.
- Stroke visibility and bleed are independent. V4 bleed extends all eligible exterior edges of a panel, so unsupported partial-edge bleed is reported rather than intentionally extending unobserved edges. An unframed page uses a hidden-stroke placeholder; blank pages use the native blank role and placeholder, with uncertainty reported when the authored role is unknown. Explicit cover roles map to editorial; other supported roles are preserved. No classifier for cover/ad/credits is introduced.
- Compare rendered normalized bounding edges to observations, record each deviation above 0.0002, separately report margin and gutter changes, and retain recognition uncertainty. Nonpositive rendered boxes and invalid projects fail. Canonical ZIP contains only README.txt and project.json; the separate JSON report contains no source art.
- The developer output helper validates before writing, stages both files in the destination directory and publishes with exclusive hard links. Existing project/report files remain untouched; failure publishing the ZIP rolls back the newly published report. Filesystem support for hard links is required. PM-05 will integrate progress/cancellation, batch recovery, summary and final native delivery.

## Verification

Run `npm test` and `PANEL_FOUNDRY_CHECKOUT=/path/to/ComicFoundry npm run test:interop` on macOS. Tests verify the executable pin, actual Creator ZIP entry list, actual reader open, native grid edit, native save/reopen, renderer geometry, same-page ordering, blank/cover handling, independent stroke/bleed, mixed-size rejection, explicit approximations, and refusal to overwrite an existing archive or report. Golden unequal-grid geometry is within 0.0002 normalized edge error, independent of the input source benchmark.

Measured single run on this development Mac with synthetic PDF fixtures (export phase only, including canonical validation and ZIP serialization; separate from native recognition time):

| Corpus | Pages | Export ms | Maximum framed normalized edge error | ZIP bytes |
|---|---:|---:|---:|---:|
| Vector | 14 | 16 | 0.032017 | 7,812 |
| Raster | 14 | 10 | 0.031482 | 7,932 |
| Stress vector | 250 | 149 | 0.032017 | 122,405 |
| Stress raster | 250 | 138 | 0.031483 | 124,501 |
| RTL vector | 14 | 9 | 0.032017 | 7,826 |
| Rotated/cropped | 1 | 2 | 0.012121 | 1,602 |
| Wide spread | 1 | 1 | 0.025098 | 1,547 |

All framed synthetic pages kept the recognized count and order without fallback; all source pages survived and actual renderer boxes are positive. The errors above compare observed boundaries to renderer output, not truth PDF boundaries; v4's single book-wide margin format cannot exactly represent all the corpus's inconsistent normalized margins. Recognition quality is separately benchmarked in PANEL_RECOGNITION.md. No real comic accuracy or finished app performance claim is made.

## Outstanding release checks

The standalone bundle compiled successfully (~185 KB). A native in-memory WebKit harness is provided for a developer smoke test: compile with `swiftc -parse-as-library -o /tmp/mapper-webkit tests/WebKitExportHarness.swift`, then run with the built script and a JSON array of PM-03 page observations. The content process terminated in the restricted development sandbox before execution (Mach bootstrap sandbox extension was denied); graphical packaging and actual Open project UI/edit/save still need verification in a normal local macOS environment. The automated checks exercise the actual editor reader, editor model, writer and renderer; they are not a manual UI test. PM-06 remains the release gate. Creator was not edited, installed or deployed.

PM-05 subsequently integrated the same verified bundle into macOS JavaScriptCore, which ran successfully without a WebKit content process. See [conversion evidence](CONVERSION_ENGINE.md). PM-06 subsequently verified actual graphical Open project, panel edit, save and reopen on a 14-page synthetic project without geometry drift on the other 13 pages. See [local MVP](LOCAL_MVP.md).


## Mixed-size PDF fit policy (owner approved)

Panel Foundry v4 still stores a single physical trim per project. Panel Mapper's desktop app defaults to **Fit mixed page sizes to the dominant trim**, with a toggle for strict size matching. The adapter/engine and developer CLI default to strict to maintain exact-format compatibility; specify `--page-sizes fit` for the CLI or `--fit-page-sizes` for the package verification command.

Fit mode chooses the most frequent displayed CropBox size (within the canonical 0.01 pt tolerance, first occurrence on a tie). Different pages are proportionally scaled and centered inside that trim using a single physical scale, not stretched independently, cropped, split or re-ordered. Recognized bounds, margins, gaps, and retained trim-contact evidence are transformed accordingly. The original source is unchanged. Each fitted page receives a canonical source-category approximate diagnostic containing original trim, selected trim and scale; the run summary marks `page_size_fitted_to_dominant_trim`. The unchanged v4 writer validates fitted dimensions and all pages. The reader/renderer still has book-wide margins and a single bleed flag; resulting geometry deviations and unsupported edges remain explicitly reported. This is not native per-page trim support.

Synthetic tests exercise strict rejection, dominant selection with an outlier first, tie behavior, uniform input stability, malformed dimensions, native read and panel IDs, fit diagnostics and actual packaged export. All 15 regular and 7 interoperability tests passed. Authorized mixed-size illustrated document: 106/106 pages retained, 104 at 396 × 594 pt (5.5 × 8.25 in), two at 413.858 × 612.283 pt fitted at scale 0.956850. Source pages 1 and 65 flagged; original displayed orientations retained; canonical reader validated 106 pages, all native IDs and art-free archive contents. 2.57 seconds / 42.83 MiB peak RSS, zero recovered errors; all pages flagged for broader recognition or representation review. No document contents or identifiers committed. No changes to Creator.
