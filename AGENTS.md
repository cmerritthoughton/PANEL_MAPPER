# Panel Mapper development

- This is the independent Panel Mapper repository. Work here; do not change, merge, install or deploy Comic Panel Creator to implement Mapper features.
- Read docs/PANEL_MAPPER_PLAN.md and docs/PANEL_MAPPER_ROADMAP.md. Keep the local, offline, art-free workflow, exact source page count and best-effort recognition. Do not store source PDFs, source art, or personal student material in Git.
- COMIC_FOUNDRY owns the versioned editable project contract. Follow contract/README.md. Coordinate changes as separate upstream issues, never change the Creator runtime by default; require its explicit release gate.
- Run npm test and relevant native benchmark checks. For contract work, also run npm run test:interop with an explicit matching upstream checkout, then validate actual editor import/edit/save. Keep student distribution independent of developer tooling.
- Report uncertainty and unsupported geometry; no hosted AI, cloud, OCR or new editor in the panel-only MVP.
