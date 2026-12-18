# Read-only consumer contract snapshot

The owner of this format and executable validation is [COMIC_FOUNDRY](https://github.com/cmerritthoughton/COMIC_FOUNDRY), not Panel Mapper. Upstream I5 is #303. The exact copied schema, reference specification and independent golden examples came from the revision recorded in upstream.json. Relative file paths in the copied specification refer to the upstream repository. Do not edit these copies as new schema authority.

When the upstream contract changes, review version/migration and import behavior, refresh these files and their hashes from the approved source revision, and run both products' tests. Never silently add unknown fields or reimplement the canonical parser/writer. PM-04 must demonstrate packaging the authoritative executable boundary as a local dependency for validated export, rather than bundling the Creator application.

For development interoperability, clone COMIC_FOUNDRY separately and check out the revision in upstream.json. Run:

    PANEL_FOUNDRY_CHECKOUT=/path/to/ComicFoundry npm run test:interop

The test verifies content hashes of shared files before importing upstream's semantic validation. This is an explicit dev/test-only dependency, not a runtime requirement for students. It does not install or modify Creator. The benchmark's PDF writer is a test fixture utility copied from upstream; it is not the shared project archive writer.
