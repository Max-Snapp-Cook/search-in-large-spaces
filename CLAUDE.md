# CLAUDE.md

Guidance for Claude Code when working in this repository.

## What this project is

A generator that turns a one-line game idea into a playable browser game. An LLM writes the
rules and then the JavaScript, a headless validator plays the game and reports errors, and
the LLM repairs the code until it passes. The result is a folder holding `index.html` +
`game.js` that runs from disk without a server.

The project used to generate Ludii `.lud` files. Commit `ca89245` replaced that with the
JavaScript generator, so the root `outputs/` (old Ludii runs, `UNO.lud`) and the Ludii stats in
`TuesdayPresentation.md` are from the previous pipeline.

## Commands

All code lives in `html-gen/` (Node, ES modules, no build step).

```sh
cd html-gen
npm install
npm run gen -- "a two-player capture game on a hexagonal board"   # generate a game
npm run validate -- fixtures/connect-four.js                       # validate, 20 playouts
npm run validate -- outputs/<run>/game.js 200 1000                 # playouts, move limit
npm test                                                           # node --test, all *.test.js
node --test tests/gameRunner.test.js                                     # one test file
```

`npm run gen` needs `BAYLEAF_API_KEY` or `GEMINI_API_KEY` in `html-gen/.env` or the repo-root
`.env`; BayLeaf is used whenever its key is set (override with `PROVIDER=gemini`). Optional:
`MODEL` / `BASE_URL` (BayLeaf, default `openrouter:moonshotai/kimi-k3.1-pro` at
`https://api.bayleaf.dev/v1`), `GEMINI_MODEL` (default `gemini-3.8-flash`), `MAX_REPAIRS`
(default 5), `LLM_TIMEOUT` (seconds for a streamed reply to finish, default 1200; timeouts are not retried),
`LLM_STREAM_RETRIES` (default 3, retries a broken stream and continues from the partial reply via `continuation.js`),
`RULES=<path to rules.md>` to skip the rules step, `STYLE=<image name in styles/ | a.png,b.jpg | style.md>` to copy an image's art style (`STYLE_MODEL` overrides the model for that vision call), `CLARIFY=false` to skip the design questions,
`OPEN_GAME=false` to stop it opening the browser. The tests do not call the API.

## Pipeline

```
idea ─▶ clarify ─▶ answers ─▶ rulesPrompt ─▶ rules.md (+ design-notes.md, brief.md) ─▶ [STYLE ─▶ style.md] ─▶ translatePrompt (+ contract.md, style) ─▶ game.js
                                                                                                                                                        │
             ┌──────────── repairPrompt ◀── validator errors ◀── validateGame ◀─────────────────────────────────────────────────────────────────────────┘
             └─▶ new game.js ─▶ validate again (up to MAX_REPAIRS times)
                                                                        │ ok
                                     outputs/<game>/versions/vNNN/index.html + game.js ─▶ open in browser
```

0. **Clarify** (`src/generation/clarify.js`): when running interactively (and `CLARIFY` is not `false`), the LLM asks up to 5 multiple-choice design questions; answers are saved in `brief.md` and passed to the rules prompt.
1. **Rules** (`src/generation/designNotes.js`): the LLM designs plain-English rules plus structured design notes after `=== DESIGN NOTES ===`, split into `rules.md` and `design-notes.md`.
1b. **Style** (`src/generation/style.js`): when `STYLE` is set, a vision call writes a style guide from reference images in `styles/` (cached as `styles/<name>.md` by image hash) and saves `style.md`.
2. **Translate**: the LLM writes `game.js` against `contract.md`, defining `window.GameEngine` (pure logic, tutorial/coach text, and LLM player interface) and `window.GameView` (rendering and input).
3. **Validate**: `src/engine/validate.js` loads the game in the real shell page under jsdom, in a child
   process with a 60s timeout. Stages: `load` → `api` → `playout` (random games at min/default/max
   player counts, checking for mutation, nondeterminism, bad results, hidden-info leaks, agent interface, `turnPhase`, `explainTurn`, and replaying the `tutorial` script on 8 random setups) →
   `ui` (clicks through the tutorial, plays through the shell with the Coach on, clicks every board element, undo/restart) → `ai` (short MCTS
   searches). A pass returns playout stats (win split, avg moves, branching factor, game-tree
   complexity).
4. **Repair**: on failure, `repairFeedback` turns the result into an error message and the LLM
   rewrites the whole file. Each attempt and its report is saved.
5. **Publish**: a passing game is written as `game.js` plus a copy of `shell/index.html`, then
   opened in the default browser.

## Files

Read [html-gen/AGENTS.md](html-gen/AGENTS.md) for editing guidance and
[html-gen/docs/architecture.md](html-gen/docs/architecture.md) for workflow interfaces.
Each main source folder has a concise README explaining its responsibilities.

| Directory | Role |
| --- | --- |
| `html-gen/src/cli/` | CLI entry points; environment, arguments, signals and terminal output |
| `html-gen/src/generation/` | Reusable generation workflow, prompts, validation/repair loop |
| `html-gen/src/playtesting/` | Agents, matches, reports and standalone replays |
| `html-gen/src/improvement/` | Evidence selection, saved plans and implementation |
| `html-gen/src/engine/` | Validator subprocess and headless engine access |
| `html-gen/src/shared/` | Provider profiles, streaming requests and named artifact storage |
| `html-gen/shell/` | Browser game UI, built-in opponents and replay UI |
| `html-gen/contract.md` | Generated GameEngine/GameView API and agent contract |
| `html-gen/tests/` | Node test suites with local mocks |
| `html-gen/fixtures/` | Known-good example engines used by tests and validation |
| `html-gen/examples/` | Reference JavaScript games supplied to generation prompts |
| `html-gen/tools/benchmarks/` | Model comparison tools; configs remain in `benchmarks/` |
| `html-gen/outputs/` | Named projects, numbered versions, playtests and improvement plans |

Use npm scripts for commands; they point directly to `src/` and `tools/benchmarks/`.
Reusable workflows must remain importable without starting jobs or loading credentials.

## Conventions

- Keep the split: the shell owns all chrome and AI; `game.js` only defines `GameEngine` and
  `GameView`. Features every game should get belong in `shell/index.html` (and `contract.md` if
  games must cooperate), not in prompts.
- `GameEngine` must stay pure and deterministic (state in, new state out; randomness only via
  the seed in state through `GameKit`). The validator and MCTS depend on this.
- Validator error messages are read by the LLM, so write them as concrete instructions for
  fixing the game.
- When changing the contract, update `contract.md`, the checks in `src/engine/validate.js`, the
  fixtures, and the tests together.
