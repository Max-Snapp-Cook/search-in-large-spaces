# Model benchmarks

`positions.js` prepares/replays saved decision cases and compares model variants. `game.js` runs full-game follow-ups from an archived initial state. `report.js` summarizes saved results. Run these through `npm run benchmark -- <config.json>`, `npm run benchmark:game -- <config.json> <variant-id>`, and `npm run benchmark:report -- <comparison-directory>`. Configuration paths remain relative to the configuration file in `benchmarks/`.

These utilities deliberately use raw HTTP requests to record exact payloads, timing, reasoning settings, and provider token details. Do not replace that measurement path casually with the application's retrying streaming transport. Shared provider settings and player prompts still come from `src/`.

Benchmark runs can make billed requests; use saved reports and mocks for routine refactors. Never count unknown usage as zero or mix results from changed cases/configurations. Test summaries with `node --test tests/modelBenchmark.test.js` from `html-gen`.
