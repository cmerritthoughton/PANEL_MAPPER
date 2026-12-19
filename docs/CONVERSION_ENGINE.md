# PM-05 · Native unattended conversion engine

Issue [#4](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/4). Implementation candidate; local CLI and reusable engine, not the released graphical application.

## Developer build and execution

On macOS with Swift/Xcode command-line tools and Node 22.18+, use the matching read-only Creator checkout with its existing development dependencies installed. The build verifies the approved shared contract and all upstream source modules, then compiles the native engine and creates its adjacent local script:

```sh
PANEL_FOUNDRY_CHECKOUT="/path/to/Comic Panel Creator" npm run mapper:build
dist/panel-mapper "/path/to/book.pdf" "/path/to/book.panel-foundry.zip" --direction ltr
```

The runtime requires only the native executable, its adjacent `panel-mapper-contract.js`, and compatible macOS system frameworks. Node, npm, esbuild, a browser or Creator checkout are not runtime requirements. `--title TITLE` optionally sets the project title (default Mapped comic); `--direction rtl` reverses reading direction; `--contract PATH` explicitly selects a trusted local contract script for developer testing. One invocation processes one complete PDF unattended. Multiple books can be processed by separate invocations. PM-06 owns graphical UX, signing/distribution and supported OS qualification.

The engine emits one JSON progress line per stage/page to stderr, with phase, completed and total. Stages: recognition, mapping, publishing, complete. Success emits a compact summary on stdout and exits 0; Ctrl-C/SIGINT and SIGTERM cancel cooperatively (exit 130, no complete event if cancelled before publication); fatal errors exit 1. System PDF operations and canonical validation cannot always be interrupted immediately. No per-page prompt or correction UI.

## Runtime design

- `ConversionEngine.convert` runs on a caller-provided worker thread, with a thread-safe cancellation token, progress callback and injectable recognizer for tests.
- Core Graphics decoder visits one page at a time. The recognizer returns only compact page observations. Raster and vector leases end inside the callback; no source raster, PDF bytes or source text is passed to the export runtime or written to diagnostics. The engine accumulates the page observations only, needed to determine the common book format.
- Recognition errors within a readable page with valid physical metadata retain the page and create a single inferred borderless, unknown-bleed placeholder. A stable failure reason is logged, not raw exception text. Cancellation does not become a recovery. Unreadable/encrypted/oversize PDFs, unavailable page metadata, mixed trim under strict policy, export validation and I/O failures are fatal. No arbitrary physical format is fabricated.
- JavaScriptCore runs the existing pinned standalone contract bundle in-process, without the earlier WebKit content process. The bridge supplies UTF-8 encoding and copies the actual canonical ZIP bytes out of the JS typed array; it does not implement a second parser/writer. The bridge deliberately exposes only cancellation and progress callbacks, no browser/network/filesystem APIs. The UTF-8 path is tested with non-ASCII project titles. The reader remains the Creator's canonical implementation and is tested independently.
- Output is staged in a private temporary directory next to the intended destination. Exclusive hard links publish both sidecars first, project archive last as the commit point. A collision or cancellation before that point rolls back this invocation's already-published files and removes staging. No existing target is replaced. The filesystem must support hard links; abrupt termination (e.g. SIGKILL or power loss) can leave a staging directory/sidecar, but never expose a partially written ZIP. Cancellation after the final link is a completed job, not a cancelled partial project.

## Local outputs

For output name `book.panel-foundry.zip`:

| File | Content |
|---|---|
| `book.panel-foundry.zip` | Canonical art-free project; only project.json and README.txt |
| `book.panel-mapper-report.json` | Unchanged canonical MappingReport v1, containing per-feature issue details and actual renderer deviations |
| `book.panel-mapper-summary.json` | Mapper-only run summary v1 (also stdout): page statuses, recognition reason codes, native and source panel IDs/order, observed/inferred geometry/border/bleed status, construction method, measured framed-page maximum error, counts, performance and aggregated recurring issues |

The separate run summary intentionally does not extend the strict shared report schema. Source IDs are absent for recovered placeholders and for truly blank pages; edge error is omitted when no framed geometry was measured. The page status is recovered, approximate, inferred or observed; exact issue categories (recognition / representation / rendering / source) remain in the canonical report. Opportunities group by category, status and feature family with distinct affected-page count and occurrence count. Recognition reason codes are retained; unsupported and approximate details remain local. No automatic GitHub posting, source filename in reports, OCR, source image or artwork.

## Verification

```sh
npm test
PANEL_FOUNDRY_CHECKOUT="/path/to/Comic Panel Creator" npm run test:interop
```

All 14 regular tests and 5 interoperability tests passed, including the new native conversion integration suite. It generates independent synthetic vector/raster, rotated/cropped, wide and mixed-size PDFs. The native CLI output opens with the actual pinned Creator reader; source and output page counts, clean panel counts, native renderer IDs/order and ZIP contents are checked. Tests cover RTL and Unicode, injected page failure, actual SIGINT, deterministic cancellation during recognition and mapping, missing/mixed-size input, and existing as well as late publication collisions at all three destination paths. Test injection flags are compiled only with MAPPER_TESTING and are absent from the release build.

Single-run synthetic test benchmark (development Mac, external wall time includes process launch and output publication; internal elapsed and RSS sampled just before staging). These are deliberately simple synthetic pages, not a prediction for illustrated books.

| Corpus | Pages | Wall ms | Internal elapsed ms | Peak RSS MiB |
|---|---:|---:|---:|---:|
| Vector | 14 | 181.5 | 43.4 | 13.92 |
| Raster | 14 | 83.6 | 72.5 | 22.83 |
| Stress vector | 250 | 466.2 | 448.6 | 27.39 |
| Stress raster | 250 | 984.0 | 962.7 | 46.95 |

A separate ordinary production build (no fault injection flags) also converted both 250-page books: vector 472.5 ms / 27.56 MiB, raster 1,097.9 ms / 47.45 MiB (internal elapsed, peak RSS), zero recovered pages. Native binary ~519 KB plus ~186 KB local contract script. Direct link dependencies are macOS/Swift system libraries, including CoreGraphics and JavaScriptCore; no Node/WebKit runtime or external service dependency. These tests ran under restricted network access; no independent network packet capture or physically disconnected Mac test was performed. The tool invokes no networking API and JavaScriptCore is not supplied a networking interface.

**Release checks:** PM-05 verifies the actual reader/renderer and a native JavaScriptCore runtime. PM-06 verified package/launch, graphical handoff and owner-authorized representative book conversion; independent disconnected run and book fidelity remain open. See [local MVP](LOCAL_MVP.md). No changes to Creator.


Mixed-size support: the task can explicitly enable proportional fit with `--page-sizes fit` (CLI) or the desktop checkbox (on by default). The same unchanged shared serializer validates the dominant trimmed coordinate space. The strict default remains for programmatic/CLI callers. See [fit policy](PANEL_EXPORT.md).
