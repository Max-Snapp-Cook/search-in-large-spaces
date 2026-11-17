# Game generation

Start at `run.js` → `generateGame(options)`. It accepts an idea or a rules file, an injectable model requester, cancellation, and progress callbacks. `prompts.js` holds generation/repair prompts. `repair.js` is the validation/repair loop also used by improvement.

Flow: load examples and contract → generate/reuse rules → reserve a named version → generate code → validate and optionally repair → publish `game.js` and `index.html`. Each completed attempt and its validator response is saved. Failure marks the version failed, so it cannot become latest.

Keep original rules fixed during repairs. `requireAgents: true` enforces the readable agent interface and endgame facts. Importing these modules must not construct a job or contact a provider. `request({stage,messages})` returns text or `{text,usage}`; transport is supplied by the caller.

Tests: `tests/architecture.test.js`, `tests/prompts.test.js`, and `tests/repairLoop.test.js`. Run `node --test tests/architecture.test.js tests/prompts.test.js tests/repairLoop.test.js`.
