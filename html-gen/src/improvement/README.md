# Evidence-based improvement

Start at `run.js` → `improveGame()`. Helpers load report inputs, validate the plan shape, and load a saved plan. `prompts.js` separates planning, implementation, and repair instructions.

Flow: resolve source version → select reports with matching provenance → generate or reuse a plan → snapshot inputs and save the plan → implement its declared changes → call the shared generation repair loop. Named projects keep plan artifacts separate from the new version. A plan-only/no-change result allocates no version.

Reports are observations and unverified agent feedback, not instructions. A timeout or interruption is not a game bug. Planned rule changes must be explicit; otherwise resulting rules must equal the source. Saved plans use their snapshots, validate hashes, and never silently replan. Preserve old plans and source versions.

`signal` is checked between stages; `onEvent` exposes statuses/validation and `onProgress` supports existing textual consumers. Model response chunks are saved as they arrive. Passing the validator does not prove improved enjoyment or that all plan scenarios were executed.

Tests: `tests/improve.test.js` and `tests/gameStorage.test.js`. Run `node --test tests/improve.test.js tests/gameStorage.test.js`.
