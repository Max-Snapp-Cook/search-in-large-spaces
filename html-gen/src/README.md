# Application source

Feature folders own generation, playtesting, and improvement. `engine/` executes and validates games; `shared/` contains named shared responsibilities; `cli/` adapts terminal input/output to workflows.

Start with [the architecture guide](../docs/architecture.md), then the relevant folder README. The dependency direction is CLI → workflows → engine/shared infrastructure. Reports are independent of match execution. Imports must not start work or read credentials. Browser code lives separately in `../shell/`.

Run all checks from `html-gen` with `npm test`. Keep cross-feature behavior covered by `tests/architecture.test.js`.
