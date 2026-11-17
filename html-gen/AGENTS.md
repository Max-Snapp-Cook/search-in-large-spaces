# Working on html-gen

Read [docs/architecture.md](docs/architecture.md) and the README in the area you change.
Update those explanations when responsibilities, public interfaces, or artifact formats change.

- Application implementations belong in `src/` and benchmark tools in `tools/benchmarks/`. Expose commands through package.json scripts; do not add root-level launchers.
- Workflows must be importable without loading credentials, contacting models, starting jobs, opening browsers, or changing process exit state. CLI modules own those actions in `main()`.
- Provider settings live in `src/shared/models.js`. Generation and playtesting intentionally have different models, limits, and retries. Preserve those profiles unless the task changes them.
- Generated code must follow `contract.md`. Keep deterministic state transitions, hidden-information masking, legal moves, and engine-derived facts separate from agent opinions and plans.
- Preserve source versions, report provenance, saved plans, partial runs, and standalone replays. Do not rewrite `outputs/` as part of routine source refactors.
- Anchor built-in assets to the project/module location. User-supplied paths remain relative to the caller's working directory.
- Use local mocks for model tests. Do not start billed generations or playtests unless the user's task authorizes them.
- Run focused tests for local changes; run `npm test` from `html-gen` after changes across workflow boundaries. Tests that invoke the validator need Node subprocess permission.
- Avoid adding speculative abstractions or one-line utility modules. Put feature-specific behavior with its feature; share only responsibilities used across features.
