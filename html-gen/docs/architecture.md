# Architecture

The project creates browser board games, tests them with independent LLM players, and applies evidence-based revisions. It is a local Node application with disk-backed artifacts; it has no dashboard server yet.

## Boundaries and entry points

| Area | Start here | Responsibility |
| --- | --- | --- |
| Commands | `src/cli/` | Parse options, load environment, own process signals, print progress |
| Generation | `src/generation/run.js`: `generateGame` | Rules → code → validate/repair → named version |
| Playtesting | `src/playtesting/service.js`: `playtestGame` | Resolve version, archive inputs, play match, build replay |
| Match execution | `src/playtesting/run.js`: `runPlaytest` | Private player memories, model replies, moves, feedback, checkpoints |
| Improvement | `src/improvement/run.js`: `improveGame` | Select evidence, create/reuse plan, implement, validate new version |
| Engine | `src/engine/validate.js`, `load.js` | Subprocess validation and timed headless engine access |
| Shared infrastructure | `src/shared/models.js`, `requests.js`, `storage.js` | Provider profiles, streaming requests, artifact layout |
| Reports/replays | `src/playtesting/report.js`, `replay.js` | Derived human-readable output, without running new model requests |
| Browser assets | `shell/` | Game shell, built-in opponents, replay controls |
| Experiments | `tools/benchmarks/` | Reproducible model comparison utilities |

Commands are exposed through npm scripts pointing directly to `src/` or `tools/benchmarks/`. Imports should target the implementing modules directly. Tests live in `tests/`; reusable example games remain in `fixtures/`.

## Model requests

`loadEnvironment()` is explicitly called by commands, never as an import side effect. `generationSettings()` serves generation/improvement; `playtestSettings()` retains independent player defaults. `createChatModel()` shares SDK construction, not retry policy.

`createGenerationRequester()` streams generation and improvement responses with a full-response timeout (1,200 seconds by default), cancellation, optional chunk persistence, and request events. SDK connection/server retries remain two. Player agents use non-streaming requests with zero SDK retries: the match runner owns their bounded retries. Benchmark utilities retain raw HTTP requests so recorded benchmark payloads and timing remain comparable.

## Progress and cancellation

Reusable workflows accept `signal` and `onEvent`; they do not install process handlers or print to the terminal. Generation emits stage, saved-rules, validation, repair, and completion events. Improvement also emits status changes; its legacy `onProgress` text callback remains supported. Playtesting retains its existing decision, error, observation, reflection, and completion events, with the disk-backed service adding artifact events. Events have a `type`; fields such as `stage`, `outDir`, `elapsedMs`, and `usage` are included where applicable. Treat event observers as synchronous except where the match/service explicitly awaits them.

Transport cancellation aborts active requests; workflows check cancellation between stages. Validation still runs in a bounded subprocess. Cancellation during validation is observed after that subprocess returns, before publishing a game. No workflow automatically resumes paid work after interruption.

## Artifact ownership

`storage.js` owns named projects, numbered directories, version selection, and discovery. Named projects store versions under `versions/vNNN`, matches under `playtests/vNNN/run-NNN`, and improvement artifacts under `plans/plan-NNN`. Latest means the newest validated playable version, never an unfinished attempt.

Plans snapshot their source/rules/reports and verify provenance on reuse. Reports distinguish calculated facts from player statements. Agent plans remain private tentative intentions. Replays embed the game and report safely so a single HTML file can be shared. Saved artifacts retain their existing formats and locations through this refactor.

Generated JavaScript is local executable code, not untrusted code contained by a security sandbox. The VM and validator timeouts bound engine execution; masking and interface checks enforce game behavior. A future dashboard must additionally isolate generated pages from management controls.

## Extending the application

Build a future dashboard on `generateGame`, `playtestGame`, and `improveGame`. Supply explicit settings, request implementations, cancellation, and event handlers. Do not invoke CLI `main()` inside a server, since it owns process signals and exit codes.

Use the full test suite after changing these boundaries. `tests/architecture.test.js` verifies import safety, provider profiles, reusable generation, cancellation, and streaming behavior. Existing integration tests cover mock-provider CLIs, real validator subprocesses, named storage, report rebuilding, and offline replay execution.
