# Command-line adapters

`generate.js`, `playtest.js`, `improve.js`, `organize.js`, `report.js`, and `replay.js` expose `main(argv)` for their commands. `entry.js` guards CLI entry points so importing them does not run a command. Validation's internal child-process entry remains with `engine/validate.js`.

Commands own argument parsing, `.env` loading, SIGINT/SIGTERM handlers, terminal formatting, browser launching, and exit codes. Reusable workflow logic belongs in feature folders. Do not call CLI `main()` from a future web server.

Built-in assets and environment files are resolved through shared paths; user arguments resolve from the current working directory. Keep defaults synchronized with `docs/commands.md`.

Tests: `tests/playtest.test.js`, `tests/improve.test.js`, and `tests/architecture.test.js` exercise local mock endpoints, command execution, and safe imports. Run `node --test tests/playtest.test.js tests/improve.test.js tests/architecture.test.js` from `html-gen`.
