# Game generation

Start at `run.js` → `generateGame(options)`. It accepts an idea or a rules file, optional `clarify` callback and `style` spec, an injectable model requester, cancellation, and progress callbacks. `clarify.js` parses and asks design questions, `designNotes.js` splits rule design notes from `rules.md`, `style.js` resolves reference images and caches vision style guides, `prompts.js` holds generation/repair prompts, and `repair.js` is the validation/repair loop also used by improvement.

Flow: resolve style → optional clarify → generate/reuse rules (splitting `design-notes.md`) → reserve a named version → write `rules.md`, `design-notes.md`, `brief.md` → optional vision style guide (`style.md`) → generate code → validate and optionally repair → publish `game.js` and `index.html`. Each completed attempt and its validator response is saved. Failure marks the version failed, so it cannot become latest.

Keep original rules fixed during repairs. `requireAgents: true` and `requireTutorial: true` enforce the readable agent interface, endgame facts, and tutorial/coach contract. Importing these modules must not construct a job, read stdin, or contact a provider. `request({stage,messages})` returns text or `{text,usage}`; transport is supplied by the caller.

Tests: `tests/architecture.test.js`, `tests/prompts.test.js`, `tests/repairLoop.test.js`, `tests/clarify.test.js`, `tests/designNotes.test.js`, and `tests/style.test.js`.
