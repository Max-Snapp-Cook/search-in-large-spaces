# Shared infrastructure

- `models.js`: explicit environment loading, distinct generation/style/player settings, SDK construction, response text normalization.
- `requests.js`: generation/improvement streaming, timeout/cancellation, transient stream retries with continuation (`continuation.js`), chunks, usage, and request progress events. Player retries remain owned by the playtest runner.
- `continuation.js`: joins partial streamed replies after transient drops without repeating fences or overlapping lines.
- `storage.js`: safe game names, atomic numbered-folder reservation, latest validated version, report/plan discovery.
- `importLegacy.js`: non-destructive import of old outputs with recorded mappings and repeatable imports.
- `paths.js`: stable project, shell, styles, and contract paths independent of the caller's working directory.

Keep secrets out of metadata and events. Preserve provider/model override precedence and distinct role defaults. Storage must never overwrite old versions or select failed work as latest. Import preserves original files and saved-plan provenance.

Avoid using this folder as a catch-all: feature-specific policy belongs in its feature folder. Tests are `tests/gameStorage.test.js`, `tests/architecture.test.js`, and model settings assertions in playtest/improvement tests.
