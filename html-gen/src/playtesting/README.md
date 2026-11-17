# LLM playtesting, reports, and replays

Start at `service.js` → `playtestGame()` for a disk-backed match. It resolves a game/version, snapshots inputs, invokes `run.js` → `runPlaytest()`, and builds a replay. The lower-level runner accepts injected engines and agents for tests/benchmarks.

`agent.js` owns response parsing and one model instance per player; `prompts.js` owns instructions. `diagnostics.js` summarizes failed requests. `report.js` renders/rebuilds Markdown without importing the match runner. `replay.js` embeds recorded data, report, and game source into the browser template.

Only masked observations reach players. Previous explanations never enter factual memory. Optional plans stay private to their player and are tentative, not engine facts. Every decision is selected from current legal moves. Invalid replies get bounded retries; no random fallback or extra semantic-review call is introduced. Interrupted/limited games stay incomplete.

Artifacts include metadata, transcript, replay JSON/HTML, reports, and snapshots. Preserve field semantics and older replay compatibility. Embedded game/code/commentary must not break script delimiters. A replay must reconstruct recorded states without regenerating setup.

Tests: `tests/playtest.test.js`, `tests/playtestDiagnostics.test.js`, and `tests/replay.test.js`. Run `node --test tests/playtest.test.js tests/playtestDiagnostics.test.js tests/replay.test.js`.
