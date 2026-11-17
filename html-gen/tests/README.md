# Tests

Run `npm test` from `html-gen`, or `node --test tests/<file>.test.js` for focused checks.

Tests use temporary fixtures and local mock model endpoints. CLI integration and engine validation launch Node subprocesses. No API credentials or paid requests are needed. Reusable sample games remain in `../fixtures/`; browser assets are in `../shell/`.

`architecture.test.js` checks module import safety, shared provider profiles, streaming cancellation, and the reusable generation workflow. Existing tests cover player privacy/retries, named storage/imports, plans, validation/repair, reports, and standalone replay behavior. Prefer behavior tests across these boundaries over tests that mirror implementation details.
