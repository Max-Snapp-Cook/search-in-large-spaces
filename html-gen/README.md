# html-gen

Generate browser board games, playtest them with independent LLM players, and improve them from saved reports. Games and replay viewers run from disk without a server.

## Quick start

```powershell
cd html-gen
npm install
npm run gen -- "a two-player capture game on a hexagonal board"
```

Set `BAYLEAF_API_KEY` or `GEMINI_API_KEY` in `html-gen/.env` or the repository `.env`. Generation uses BayLeaf when its key is present, unless `PROVIDER` overrides it. Generation and improvement have a 1,200-second request timeout by default; playtest requests retain their separate 60-second default.

Games are stored by title with numbered versions. Replace `gyre` below with your game's folder name:

```powershell
npm run playtest -- gyre --planning on --endgame-awareness on
npm run improve -- gyre --plan-only
npm run improve -- gyre --from-plan latest
npm run playtest -- gyre
npm run replay -- outputs/gyre/playtests/v002/run-001
```

Planning and endgame emphasis are off unless enabled. BayLeaf playtests default to Kimi with low reasoning effort. Open a match's `replay.html` to watch it or share that file alone.

See the [command reference](docs/commands.md) for all options, provider settings, selecting reports or versions, saved-plan reuse, benchmarks, and importing older output folders. Use the npm commands to run workflows and benchmark tools.

## Code layout

| Directory | Responsibility |
| --- | --- |
| [src/cli](src/cli/README.md) | Command arguments, environment, signals, terminal output |
| [src/generation](src/generation/README.md) | Rules, code generation, validation and repairs |
| [src/playtesting](src/playtesting/README.md) | Player agents, matches, reports, replays |
| [src/improvement](src/improvement/README.md) | Report analysis, saved plans, revised versions |
| [src/engine](src/engine/README.md) | Headless engine access and validation |
| [src/shared](src/shared/README.md) | Provider configuration, streaming, artifact storage |
| [shell](shell/README.md) | Browser game UI and replay controls |
| [tests](tests/README.md) | Unit and integration tests with local model mocks |
| [tools/benchmarks](tools/benchmarks/README.md) | Model comparison experiments |

Read [architecture.md](docs/architecture.md) for workflow interfaces and data flow, [AGENTS.md](AGENTS.md) for editing guidance, and [contract.md](contract.md) for the generated game's API. Application code lives in `src/`; benchmark tools live in `tools/benchmarks/`.

## Saved games

```text
outputs/gyre/
  project.json
  versions/v001/          # rules, code, playable page, validation attempts
  versions/v002/
  playtests/v001/run-001/  # report, transcript, metrics, standalone replay
  plans/plan-001/          # plan, source/report snapshots, model responses
```

Commands select the latest validated version by default. Use `--version v001` to select a specific version. Failed attempts remain available for inspection and do not become the latest playable version. Refactoring the application does not migrate or rewrite existing outputs.

## Development

```powershell
npm test
node --test tests/gameRunner.test.js
npm run validate -- fixtures/connect-four.js
```

Tests use local mocks and do not make paid model requests. Validation tests launch Node subprocesses. The reusable workflows are ready for a future web interface; no dashboard server is included yet.
