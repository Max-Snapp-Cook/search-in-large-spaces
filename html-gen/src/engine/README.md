# Game execution and validation

`load.js` exposes timed, detached calls to a generated GameEngine for playtests. `agentInterface.js` checks readable context/observations/actions and strips known RNG seed fields. `validate.js` runs full validation in a Node child process, including engine checks, random playouts, UI interaction, and built-in AI behavior.

The validator's `--child` entry point is an internal subprocess protocol. Keep its stdout machine-readable; diagnostic logging must not corrupt its JSON response. Validator repairable stages are deliberately distinct from setup/process failures.

Preserve synchronous timeouts, non-mutation checks, deterministic transitions, result shape checks, hidden-state masking, and terminal-state support. Validation uses the real `shell/` assets but does not require native canvas. Executing local generated JS is not a security sandbox.

Tests: `tests/gameRunner.test.js`, `tests/agentInterface.test.js`, and `tests/shell.test.js`. Run `node --test tests/gameRunner.test.js tests/agentInterface.test.js tests/shell.test.js`; subprocess permission is required.
