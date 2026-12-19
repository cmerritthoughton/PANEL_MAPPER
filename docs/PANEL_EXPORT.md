# PM-04 · Editable project export

Issue [#3](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/3). Merged in PR #16; graphical editor acceptance remains open, not a released converter.

## Design

The producer consumes PM-03's ordered observations, not a PDF or raster buffer. The adapter uses the canonical v4 format, editable tiling, gutter layout, renderer, strict producer validation and archive writer from the exact COMIC_FOUNDRY revision in contract/upstream.json. The executable dependency manifest contains hashes of all 29 upstream modules in the actual bundle closure, verified against that revision. Build-time esbuild comes from the developer's pinned Creator checkout; the generated browser bundle contains no application UI, Node imports, source pages or network service dependencies.

- One native plan per source page; preserve displayed trim in PDF points converted to inches, reading direction and page order. Mixed trim sizes are fatal in v4.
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
