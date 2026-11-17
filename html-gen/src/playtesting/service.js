import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { loadPlaytestEngine } from "../engine/load.js";
import { resolveGame, playtestsDirectory, numberedDirectory } from "../shared/storage.js";
import { createPlayerAgent } from "./agent.js";
import { runPlaytest } from "./run.js";
import { buildReplayViewer } from "./replay.js";

// Disk-backed workflow shared by CLI and future dashboard; the lower-level runner stays injectable.
export async function playtestGame({ game, version, players, rulesFile, outputParent, settings,
  signal, onEvent = () => {}, agentFactory, ...options }) {
  signal?.throwIfAborted();
  const resolved = await resolveGame(game, version), gameFile = resolved.gameFile;
  const engine = await loadPlaytestEngine(gameFile);
  try {
    players ??= engine.info.players;
    if (!Number.isSafeInteger(players) || players < engine.info.minPlayers || players > engine.info.maxPlayers) throw new Error(`Game supports ${engine.info.minPlayers}–${engine.info.maxPlayers} players`);
    let rules = engine.info.rules;
    try { rules = await fs.readFile(rulesFile ? path.resolve(rulesFile) : path.join(resolved.gameDir, "rules.md"), "utf8"); }
    catch (error) { if (rulesFile || error.code !== "ENOENT") throw error; }
    if (typeof rules !== "string" || !rules.trim()) throw new Error("Provide rules.md or GameEngine.rules before playtesting");
    const outDir = await numberedDirectory(outputParent ? path.resolve(outputParent) : await playtestsDirectory(resolved.gameDir), "run-");
    const code = await fs.readFile(gameFile);
    await fs.writeFile(path.join(outDir, "game.js"), code);
    await fs.writeFile(path.join(outDir, "rules.md"), rules);
    options.moveTokens ??= settings.outputTokenLimits?.move ?? 350;
    options.reflectionTokens ??= settings.outputTokenLimits?.reflection ?? 1200;
    await onEvent({ type: "run_created", game: engine.info.name, players, provider: settings.provider, model: settings.model, outDir });
    const result = await runPlaytest({ engine, rules, players, outDir, ...options, provider: settings.provider, model: settings.model, signal,
      provenance: { gameFile, gameSha256: createHash("sha256").update(code).digest("hex"), reasoning: settings.reasoning,
        ...(resolved.version ? { version: resolved.version, project: resolved.project.slug } : {}),
        outputTokenLimits: { move: options.moveTokens, reflection: options.reflectionTokens } },
      agentFactory: agentFactory ?? (() => createPlayerAgent(settings, options)), onEvent });
    if (result.replay.initialState) {
      try {
        result.replayFile = await buildReplayViewer(outDir);
        await onEvent({ type: "replay_created", file: result.replayFile, outDir });
      } catch (error) {
        result.replayError = error.message;
        await onEvent({ type: "replay_failed", error: error.message, outDir });
      }
    }
    return result;
  } finally { engine.close(); }
}
