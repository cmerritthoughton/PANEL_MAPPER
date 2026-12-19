# Local panel-only MVP — PM-06 (#5)

## Run the development candidate

On the development Mac, open `dist/Panel Mapper.app` in Finder, or extract the host-specific `dist/Panel Mapper-macOS-arm64.zip` and open the app. Select a local PDF, choose left-to-right or right-to-left reading, select a writable output folder, enter a project name and select **Map PDF**. Progress and cancellation are native controls. On completion, select **Show in Finder** and use Panel Foundry's **Open project** to open the `.panel-foundry.zip`. The two diagnostic JSON sidecars remain beside the project. Inspect flagged pages before relying on the panel count or geometry. Source PDF is never embedded or modified. Existing output files are not overwritten; use a different name or folder. The app does not launch or modify the editor, use OCR or contact a service.

Developer build (pinned matching upstream checkout is needed only to build/test, not to run):

```sh
PANEL_FOUNDRY_CHECKOUT="/path/to/Comic Panel Creator" npm run mapper:app -- dist
PANEL_FOUNDRY_CHECKOUT="/path/to/Comic Panel Creator" npm run test:interop
npm test
```

Build into a new folder if the app or ZIP already exists. The package includes the Swift executable, local pinned contract JS, Info.plist and code signature; no Node, Xcode, remote service, embedded PDF or external runtime is needed to run. It is a host-architecture, ad-hoc-signed local development build, not notarized public distribution. The declared minimum is macOS 13; verified on macOS 15.7.3 arm64 only. Intel and older macOS are not qualified.

## Acceptance record — December 18, 2026

- 14 regular and 6 interoperability tests passed. New package test extracts the distributable archive, verifies signature and contents, converts 14-page vector/raster and 250-page vector/raster books, checks the canonical reader/renderer IDs, validates reports, checks no embedded artwork, and tests collision refusal and mixed-size rejection.
- Packaged synthetic benchmark (internal elapsed / peak RSS): 14 vector 41.2 ms / 14.30 MiB; 14 raster 73.4 ms / 23.33 MiB; 250 vector 457.0 ms / 28.11 MiB; 250 raster 995.8 ms / 47.70 MiB. These are synthetic, not accuracy claims.
- Separate installed Panel Foundry build 5a4a4e0: GUI Open project on 14-page synthetic output, change page 1 from one panel to two, set disposable title, save through actual UI, reopen saved archive through actual UI; title, 14 page count and two-panel grid observed. Pinned reader comparison found zero geometry drift on remaining 13 pages. Restored prior saved user project afterward. No Creator source, binary or deployment change.
- Owner-authorized representative illustrated PDF: selected and converted through actual Panel Mapper UI, progress and completion observed. 35 of 35 pages retained, zero recovered errors, 1.42 s elapsed / 147.70 MiB peak process RSS (GUI includes UI overhead). Pinned reader, native IDs, canonical report, and archive contents verified; only README.txt and project.json, source SHA unchanged. No source art, document identifiers, or outputs committed. 34 pages approximate and 1 inferred; all 35 flagged. 22 pages required alternative layout, 18 had inset suppression, 10 had overlap ambiguity, 26 hit raster line limit, 34 had margins approximation. No annotated truth, so no real-book accuracy claim; the result is structurally editable but not a faithful map of this comic. PM-07 should address these gaps, using original synthetic reproductions rather than the book itself in Git.
- No networking APIs or service dependency; local execution under restricted network access. Attempted independent deny-network process sandbox was unavailable; a physically disconnected test remains pending. No network settings changed.

## Release checklist

- [x] Separate native app compiles, signature verifies, GUI launch and real local conversion observed.
- [x] Synthetic fixtures, stress benchmarks, canonical format / art-free checks, error and cancellation engine tests.
- [x] Actual existing editor synthetic open/edit/save/reopen without geometry drift outside edited page.
- [x] Representative book processed with explicit authorization, limitations recorded; real-book recognition quality **not** accepted.
- [ ] Independent disconnected end-to-end test.
- [ ] Panel recognition quality suitable for student use (PM-07 and subsequent evaluation).
- [ ] Notarized distribution and other architectures/OS versions, if chosen for public release.

Development candidate only. Do not promote as student-ready until the offline and quality gates are resolved.

### Follow-up: standard-grid recognition correction

The original real-book run above is retained as the baseline, not the latest result. Following owner feedback, an independent gutter-first raster pass now recovers explicit grid structure even when dense artwork exhausts the rectangle-run budget. Five pages that were previously mapped as two or three panels now export as true 2×4 grids, and the next two as true 2×3 grids. Native fallback layouts decreased from 22 to 3 pages; 35/35 pages retained, 0 recovered errors. See [recognition evidence](PANEL_RECOGNITION.md). A new candidate can be built into `dist/recognition-grid`; existing package and map remain untouched for comparison. No manual whole-book ground truth, and complex pages/margin fidelity still need work.


### Follow-up: mixed-size books

The owner approved proportionally fitting differently sized pages to the dominant trim rather than refusing the entire book. **Fit mixed page sizes to the dominant trim** is on by default in the desktop app; deselect for strict matching. A 106-page authorized local book with two larger pages converted successfully in 2.57 s, both size changes explicitly reported, no dropped pages or source changes. Its recognition quality is not yet validated. The updated app/ZIP can be built into `dist/mixed-page-sizes`; see [fit policy](PANEL_EXPORT.md).
