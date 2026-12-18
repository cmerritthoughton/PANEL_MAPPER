# Panel Foundry shared project file specification — v4

I5 / [#303](https://github.com/cmerritthoughton/COMIC_FOUNDRY/issues/303). Implemented December 18, 2026. Automated conformance passed; manual UI verification remains. The common format is the native Panel Foundry project; Panel Mapper is a producer, not a competing format or an alternative renderer.

## Contract and authority

| Artifact | Purpose |
| --- | --- |
| `app/project.ts` | Authoritative `BookProject`, `PagePlan`, migration and parser; version constant |
| `app/projectFile.ts` | Shared archive reader/writer and extension |
| `app/projectContract.ts` | Dependency-light producer validation, art-free output, source preflight, nonuniform tiling adapter, actual geometry inspection, diagnostic report validation |
| `schema/project-v4.schema.json` | Generated JSON Schema (structural, from TypeScript types) |
| `schema/mapping-report-v1.schema.json` | Generated structural schema for optional standalone diagnostics |
| `scripts/generate-project-schema.mjs` | Rebuilds schemas directly from the TS declarations; `npm run schema:check` detects divergence |
| `examples/panel-mapper/golden.project.json` | Independent art-free producer example, not an exported editor save |
| `examples/panel-mapper/golden.geometry.json` | Independently calculated normalized trim corners for the example's first page |
| `tests/projectContract.test.mjs` | Consumer import, renderer conformance, edit/reopen, producer and source validity |

Structural schema is not a replacement for the semantic parser. The generator reads model types, including their nested records, tuples, unions and optional fields; numeric bounds, relationships and named presets are enforced by the executable model. Producers must run the shared validator before writing. Other languages can use the JSON schema and the golden files, and invoke the JS/TS validation boundary for final conformance. Do not fork the schema or hand-maintain another definition.

## Archive and compatibility

File extension: `.panel-foundry.zip`. Standard ZIP, root `project.json` UTF-8 JSON object, optional `README.txt`, optional `roughs/<id>.jpg` for the editor's own roughs. Current writer stores entries without compression; reader also supports raw-deflate ZIP members. The editor continues opening legacy plain setup JSON and supported versions 1–4, migrating them to v4. The editor also accepts an enclosing folder containing project.json. New producer output always uses root project.json and version 4, and has **no roughs, original PDF, source artwork, thumbnail or embedded image**. Diagnostics are a separate local JSON file, not another editable project or archive asset.

A newer, unsupported major project version must fail with an update message. New producers use the strict canonical validator; legacy import retains its existing repair/migration behavior. New semantics that an older reader would drop or interpret differently require a new project version and explicit migration/compatibility test, not a silent optional field. Changes to the structural schema are generated, checked and reviewed with the parser/model. The existing file extension remains unchanged.

## Model and defaults

The root object holds `version: 4`, `title`, `pageCount` (integer 1–400), `plans` keyed by 1-based decimal page number; optional book format, composer, lettering, voices, binding, stock lines, credits, custom presets, cover guides, etc., are specified in the generated schema. The existing app supports sparse plans through `defaultPlan` (Six-panel grid, empty notes and turn); a mapped document must instead have an explicit plan for **every** source page. Canonical producer data contains the actual parser defaults (for example `notes: ""`, `turn: ""`; a recognized `preset` even when the page supplies its own grid). Omit optional settings that have no value rather than storing unknown fields, null or redundant normalization-equivalent settings.

Page roles: credits, ad, editorial, blank, or absent for story. Use a single native 1×1 grid with hidden stroke for an unframed or blank source page when no distinct panels are recognizable; mark blank only if genuinely blank. This is an analysis placeholder, not a claim that a story beat was observed. Do not insert covers or dummy pages into the PDF page count.

- **IDs and order:** native preset and grid panel IDs are decimal strings; a grid cell holds the integer panel ID and all its cells form a rectangle. Producers provide contiguous IDs in intended reading order; renderer mirrors the LTR construction for RTL. `panelOrder` is an optional native reorder with renumbering, not a stable global UID. Balloon IDs must be nonempty and unique within the page; each line refers to a real panel in that page's effective drawn layout. A page index and local panel ID identify a panel in the current saved document; edits can remap these IDs via existing edit rules. Stable external provenance across arbitrary structural edits is not supported in v4.
- **Page format:** book-level dimensions are inches at printed size; `units` is display only; `scale` is board / print; board size in inches; resolution integer pixels per inch. Both binding side and reading direction are explicit. Set `innerByHand: true` if a producer needs to preserve measured margins instead of binding-derived margins. Format bounds and live area minimum are enforced by `formatProblem`. One common trim size across the book.
- **Layout:** preset or `grid` (1–24 rows/columns); optional weights, moves, gutter and line widths, slants, cuts, insets, overlap/tilt/round styles and panel order are the existing editable primitives; no duplicate cached polygon source of truth. Style overrides keyed by `<page>:<layout name>:<panel id>`, or `spread:<layout name>:<panel id>`. Grid layout name is `Custom grid`. Gutter widths vary by axis/page and individual gutter line. The live base range is 8–40 sheet units; per-line widths have their own native bounds. A line key such as `x:0.3333` names a line, or `x:0.3333@0.5000` names a segment, before its move; individual width keys address the line at its resolved position. Use native helpers instead of constructing unsupported keys.
- **Infinite versus bleed:** `PanelStyle.stroke: false` hides all borders independent of `bleed`; `sides`/breaks/openEdge can hide individual portions. `bleed: true` extends eligible live-area edges to trim plus configured bleed. A full-bleed source with unknown out-of-trim art uses format bleed 0; never invent hidden artwork. The older v1 field called infinite meant bleed; v1 migration handles that historical name. Infinite panels are conceptually borderless in the new analysis workflow.
- **Spreads:** native marked page pairs use the book's shared spread layout; the spread layout spans x=0 to 2 in logical construction coordinates. A PDF supplied as one wide page remains one source/output page; do not mark it as two pages automatically. A book of equally wide source pages is representable; a mix of normal and wide pages is not faithfully representable in v4.
- **Lettering:** `PagePlan.lines` is authoritative for script and balloons. Each line has `id`, `panel`, `kind` (speech, thought, whisper, caption, sfx), `speaker`, editable `text`, and `balloon: {x,y,w,h,tail}`. Body coordinates and tail target are fractions of the panel box with top-left origin; x/y and tail coordinates range −1 to 2, width/height 0.05 to 3; tail is an object or null. The renderer uses the tail target to construct a styled tail, not a literal stored outline endpoint. Set pinned/shaped when appropriate to retain manual placement and shape. Text is up to 2,000 characters; speaker up to 60. Optional style/shape, joins, paint, caption roles, type effects and typography settings are in the generated schema and parser. Original lettering font, precise line wrapping and inferred text geometry are later recognition/editor enhancements; do not claim exact reproduction of vector letterforms.
- **Advanced data:** shots, perspective grids, values, armatures and other current editor records are optional. A guessed shot must not silently create a perspective grid. The existing `everything()` test covers the whole persisted model.

## Coordinate systems

1. **PDF source:** page index, displayed CropBox dimensions (after rotation), PDF points at 72/in. The decoder must normalize PDF origin/rotation before handing observations to the adapter; no unrotated PDF points in a project.
2. **Observed trim fractions:** top-left origin; x increases right and y down; width/height normalized independently, visible source range 0…1. Convert to physical trim using actual source width/height. A measured panel boundary at x=0.2 is not a grid line at x=0.2 unless margins/gutters are zero.
3. **Native logical layout:** top-left origin in LTR construction; x/y/w/h are fractions of the *live panel field*, before gutter adjustment. Right-to-left books mirror this construction. `editableTiling()` accepts these logical rectangles in panel ID order. It creates a topological grid and native moves, then checks the resolved edges against the requested geometry (maximum accepted edge error 0.0002 in field fractions). It can preserve nonuniform divisions that do not lie on any uniform 24-cell grid, within native line-move limits.
4. **Sheet units:** 100 units per board inch, trim centered on board. `sheetGeometry(format)` supplies offsets and field, `panelBoxes()` applies margins, gutters, bleed, slants, cuts, overlap and inset geometry. For ordinary LTR non-bleed panels, x-start = field.x + logicalX × (field.width + gutterAcross), x-end = field.x + logicalRight × (field.width + gutterAcross) − gutterAcross; similarly for y. Individual line width shifts each side by half the width difference. Use renderer functions for actual geometry, not approximate grid rectangles.
5. **Inspection:** `resolvedPageGeometry(project,page)` returns actual renderer polygons (outer + disjoint holes), border edge states, bleed-edge flags and reading order normalized by the printed trim, not clipped to it. Values beyond 0…1 are intentional for bleed or a composed spread; consumers intersect with source trim as needed. `panelBoxes` and the shared renderer remain authoritative. A fully hidden border may also result from individual edge controls; inspect the edge states in addition to the stroke-derived infinite flag.

## Producer API

```ts
import {
  sourcePageFormat, editableTiling, tilingPlan, validateMappedProject,
  mappedProjectFile, validateMappingReport, resolvedPageGeometry
} from "./app/projectContract.ts";
```

- `sourcePageFormat(pages, reading)`: preflight already rotated PDF points, contiguous page numbers, count and physical sizes; returns a zero-bleed, zero-margin source format when supported. Producer may set safe margins to measured values. No hidden geometry invention.
- `editableTiling(rectangles)`: receives logical field rectangles with no gaps or overlaps in ID order, returns grid + moves + measured maximum field error, or an explicit error. Arbitrary non-tilings, very narrow panels or complex cuts require existing specialized primitives or a reported approximation. No forced preset snapping. PM-03/PM-04 own observation-to-logical conversion and detection, not this foundation.
- `validateProducerProject(value)`: shared parse, reject any dropped/changed serialized field, reject page keys outside the declared project. Caller must emit canonical records rather than rely on repair. This stricter check is intentionally not imposed on old hand-authored files.
- `validateMappedProject(value, source?)`: above plus one explicit plan per PDF page, no roughs, real balloon panel references, usable rendered boxes, and if given source metadata validate exact source count and trim (within 0.01 PDF points).
- `mappedProjectFile(value, date?, source?)`: validates and serializes with the same ZIP writer for the actual Open project operation. Supply source metadata for full source conformance. Save diagnostics separately.
- `validateMappingReport(value)`: validates version 1 report, 1-based in-range page references and compact records with feature/category/status/reason. No source images; no automatic issue posting. Distinguish recognition from representation, rendering and source limitations.

## Explicit limitations and follow-ups

The editor has a single book format and a 400-page maximum. Mixed trim sizes, normal-page/wide-page mixtures, source trim outside format bounds, and >400 pages are rejected at preflight rather than stretched, silently split or truncated. Homogeneous wide books work as one PDF page per output page. Mixed sizes and greater page-count capacity require explicit Panel Foundry model/rendering work before the converter promises them. The contract supports the current editable native panel vocabulary; arbitrary disconnected/curved panel outlines and independent outer margins per page are not directly represented. The nonuniform tiling adapter extends useful coverage without a new persisted field. Producers must log unsupported geometry, not change the storytelling decision invisibly. Future shared-contract changes must be deliberately versioned if they cannot be faithfully interpreted by the existing reader.

This issue does not implement PDF parsing, computer vision, OCR, or the application launcher. It establishes the portable file contract and reusable geometry/validation boundary for those issues.

## Conformance

Run `npm run schema:check`, `npm run typecheck`, `npm run test:unit`. `node --test tests/projectContract.test.mjs` isolates producer conformance. To package the independent fixture locally, use `node scripts/make-mapped-example.mjs <output path>`. Open that archive through Panel Foundry's existing Open project; inspect four pages and edit a panel/balloon. The fixture contains no source artwork. A renderer comparison is in the automated tests; manual UI/print inspection is a separate qualification check.
