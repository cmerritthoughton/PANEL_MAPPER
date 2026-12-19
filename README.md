# Panel Mapper

Independent, local analysis companion for Comic Panel Creator (Panel Foundry). It will read a PDF and reconstruct the page layouts as an editable, art-free native project. Later phases add balloons, tails, lettering and educational analytics.

**Current state:** Shared project format and baseline benchmark implemented; local ingestion merged; rectilinear recognition merged; editable export merged and graphical handoff verified; native conversion engine merged; separate native macOS development candidate built and tested. A gutter-first correction now recovers standard dense-art grids; broader real-book detection quality and disconnected release test remain open. macOS Swift/Core Graphics is the chosen first target. No cloud, no source art in outputs, no Creator app modification.

- [Product plan](docs/PANEL_MAPPER_PLAN.md)
- [Milestone and issue roadmap](docs/PANEL_MAPPER_ROADMAP.md)
- [Runtime benchmark](docs/PANEL_MAPPER_RUNTIME.md)
- [Versioned Creator contract snapshot](contract/README.md)
- [Native ingestion implementation and test evidence](docs/PDF_INGESTION.md)
- [Panel recognition implementation and test evidence](docs/PANEL_RECOGNITION.md)
- [Editable project export and verification](docs/PANEL_EXPORT.md)
- [Native unattended conversion engine](docs/CONVERSION_ENGINE.md)
- [Standalone local MVP, installation and release gates](docs/LOCAL_MVP.md)
- [M1A recognition accuracy milestone and provisional gates](docs/RECOGNITION_ACCURACY_MILESTONE.md) ([#20](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/20))
- [Next work: local annotated benchmark and baseline (#21)](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/21)
- [Pending local MVP release gate (#5)](https://github.com/cmerritthoughton/PANEL_MAPPER/issues/5)

## Development

Node 22.18+ (native TypeScript stripping); the native decoder benchmark also needs macOS and Xcode Command Line Tools. No npm dependencies.

```sh
npm test
npm run mapper:fixtures -- /tmp/mapper-fixtures --stress
npm run mapper:benchmark -- /tmp/mapper-benchmark --stress
npm run mapper:recognition -- /tmp/mapper-recognition --stress
```

Use the optional pinned upstream checkout for `npm run test:interop` as documented in contract/README.md. The historical decoder benchmark measures prototype geometry; the recognition benchmark exercises the production detector. Neither qualifies an illustrated real book or a finished converter.

Build and run the local native CLI (no runtime Node or browser required):

```sh
PANEL_FOUNDRY_CHECKOUT="/path/to/Comic Panel Creator" npm run mapper:build
dist/panel-mapper "/path/to/book.pdf" "/path/to/book.panel-foundry.zip"
```
