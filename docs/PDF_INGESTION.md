# PM-02 — Local PDF ingestion and coordinate normalization

Issue [#1](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/1). Merged via [PR #14](https://github.com/cmerritthoughton/PANEL_MAPPER/pull/14).

## Interface

`panel-mapper/native/PDFIngestion.swift` contains the system Core Graphics decoder; no external runtime, network, UI, panel recognition or project writer is imported. A consumer calls:

```swift
try LocalPDFDecoder.forEachPage(at: localPDFURL, cancelled: isCancelled) { page in
    let metadata = page.metadata
    let evidence = page.vector
    if evidence.requiresRaster {
        try page.withRaster(maxLongEdge: 1000) { raster in
            // Analyze this page's grayscale pixels synchronously.
        }
    }
    // Return compact observations only, never source pixels or PDF content.
}
```

The PDF is opened once, pages are visited in original 1-based order, and each visit runs inside an autorelease pool. MediaBox and effective CropBox (intersected with MediaBox), clockwise display rotation, UserUnit and displayed physical size in PDF points are available. Normalization/inverse normalization are affine transformations from unrotated PDF user space to top-left displayed trim fractions. Wide pages remain single pages; no guessing whether they represent two printed pages. Mixed-size pages remain inspectable; distinct trims are not directly representable in v4. Mapper can explicitly fit to the dominant trim during export (see [fit policy](PANEL_EXPORT.md)); the canonical upstream preflight remains unchanged.

The scanner records local path control-point evidence, stroke/fill paint category, graphics-state transforms, whether clipping is uncertain, text-show operator counts and external-object use. These are raw observations, not detected panels or recovered lettering. Form XObjects, arbitrary clipping, text placement and character decoding are not interpreted; uncertain paths and external objects request raster analysis. The path list is a sequence of control points, not a reconstructed outline. PM-03 adds a straight-single-subpath eligibility flag and explicit close-path support to avoid mistaking curved control points for rectangular frames. PM-03 decides adequacy of evidence; it may request raster even if vector evidence is present.

Rasterization is opt-in per page, grayscale on white, with a default long edge of 1,000 and hard ceiling 2,048 pixels (at most 4 MiB of raw 8-bit pixel storage, excluding Core Graphics internals). Rounding may introduce subpixel padding to preserve aspect. Pixel views have callback lifetime only; do not retain or copy art. The page lease expires at the end of the visit, even if a consumer retained the metadata/evidence. Vector storage is limited to 4,096 paths, 4,096 points per path, 100,000 total points and 100,000 registered operators. Limits trigger incomplete evidence and a raster request. These are application-owned limits, not a hard cap on internal PDF decoding memory, decompressed images, parsing time or hostile files. A cancelled scan stops at the next registered operator check; cancellation during Apple's synchronous raster/open call takes effect when that call returns. No temporary source images or output projects are written.

Unreadable, missing, malformed (as detected by Core Graphics), encrypted and over-400-page PDFs fail with actionable messages. The decoder does not solicit passwords. Empty/ambiguous content is not an ingestion error. Source document errors and cancellation propagate; a caller cannot claim success after a thrown error. Cancellation must be delivered through a thread-safe flag by a future UI/runner.

## Reproduction and evidence

```sh
npm test
PANEL_FOUNDRY_CHECKOUT="/path/to/matching/Comic Panel Creator" npm run test:interop
npm run mapper:benchmark -- /tmp/panel-mapper-benchmark --stress
```

December 18, 2026 on the development Mac (Apple M2 Max/macOS 15.7.3):

- Existing fixture/metrics tests passed (3); contract interop passed (1), verifying all pinned shared-file hashes and source format acceptance/rejection. No upstream writes.
- Benchmark rerun: all 28 rows preserve exact page count and dimensions. Direct Core Graphics matching stress-vector p50 0.006 ms/page, p95 0.010, peak RSS 5.2 MiB; stress-raster p50 2.227 ms/page, p95 2.809, peak RSS 27.4 MiB. These are historical **probe** measurements, not new production decoder throughput or real-book recognition accuracy.
- New native acceptance tests compile Swift and exercise all six synthetic corpus documents (534 pages), including both 250-page stress inputs; check actual source sizes and rotation, vector corner coordinates, bounded raster decoding, blank/nonstory retention, all four rotations and inverse coordinate roundtrips. Additional fixtures test transformed vector evidence, text operator metadata, clipping signal, negative crop origin, UserUnit, corrupt/missing/encrypted inputs, 401-page rejection, cancellation during scanning and between pages, expired page lease and invalid raster cap. All passed.

No claim of complete recognition, real-world PDF accuracy, all malicious/corrupt input detection, or manual editor handoff. The benchmark remains intentionally independent of the production ingestion code. PM-03 recognition now consumes this interface; see [recognition evidence](PANEL_RECOGNITION.md).
