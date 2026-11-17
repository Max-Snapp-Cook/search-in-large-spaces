# Browser assets

`index.html` is the fixed game shell and GameKit implementation used by generated `game.js` files. It also supplies the built-in computer player. `replay.html` and `replay.js` provide offline replay controls, perspectives, commentary, plans, and embedded report display.

Server-side builders extract GameKit and substitute template markers; preserve those boundaries and DOM IDs when changing assets. The replay builder embeds source and data safely in a standalone file. Replay controls must never submit new game moves. Perspective filters are presentation controls, not protection against someone inspecting the full organizer artifact.

Generated GameView implementations follow `../contract.md`. Browser assets cannot contain credentials or import server modules. Verify with `node --test tests/shell.test.js tests/replay.test.js` from `html-gen`.
