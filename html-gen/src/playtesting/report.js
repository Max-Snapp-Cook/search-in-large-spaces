// Rebuild a saved report from existing evidence only; no engine execution or LLM requests.
import fs from "node:fs/promises";
import { constants } from "node:fs";
import path from "node:path";
import { reflectionFields } from "./prompts.js";
import { summarizeDiagnostics, renderDiagnostics } from "./diagnostics.js";

export function renderReport(metadata, moves, reflections) {
  const lines = [`# ${metadata.game || "Game"} — LLM playtest`, "",
    `Status: **${metadata.status}**. Decisions played: ${moves.length}.`,
    `Model: ${metadata.provider} / ${metadata.model}.`,
    `Result: ${JSON.stringify(metadata.result ?? null)}.`,
    metadata.reason ? `Stopped because: ${metadata.reason}` : "",
    `Feedback: ${metadata.feedbackStatus}.`, "",
    ...(metadata.agentOptions ? [`Agent features: planning **${metadata.agentOptions.planning ? "on" : "off"}**; endgame guidance **${metadata.agentOptions.endgameAwareness ? "on" : "off"}**.`, ""] : []),
    "These are simulated player reactions from one run, not evidence of human enjoyment or game balance.",
    "Recorded facts and selected actions come from the engine and runner. Subjective reflections and explanations are unverified agent opinions.",
    "This organizer report and transcript can contain private player information. Do not feed them to opponents during play.", "",
    ...renderDiagnostics(metadata), "## Player reflections", ""];
  for (const player of metadata.seats || []) {
    lines.push(`### Player ${player.player}: ${player.name}`, "");
    const facts = metadata.statistics?.players.find((item) => item.player === player.player);
    if (facts) lines.push("**Recorded facts**", "",
      `Personal decisions: **${facts.yourDecisionCount}**. Match decisions: **${facts.matchDecisionCount}**.`, "",
      `Action counts: ${JSON.stringify(facts.actionCounts)}.`, "",
      `Outcome: ${facts.outcome}. Final score: ${facts.finalScore ?? "not provided by engine result"}.`, "",
      `Game metrics: ${JSON.stringify(facts.gameMetrics)}.`, "");
    lines.push("**Subjective reflection (unverified)**", "");
    const reflection = reflections.find((item) => item.player === player.player);
    if (!reflection?.feedback) lines.push(`Feedback unavailable: ${reflection?.error || "not collected yet"}.`, "");
    else for (const field of reflectionFields) lines.push(`**${field}:** ${reflection.feedback[field]}`, "");
  }
  lines.push("## Turn commentary", "");
  for (const move of moves) {
    lines.push(`### Decision ${move.decision} — Player ${move.player}`, "",
      `**Selected action: ${move.action.label}**`, "",
      `Recorded move: ${JSON.stringify(move.move)}${move.publicEvent ? ` — ${move.publicEvent}` : ""}`, "",
      `Agent feeling (subjective): ${move.feeling}`, "", `Agent explanation (unverified): ${move.reason}`, "");
    if (Object.hasOwn(move, "plan")) lines.push(`Previous tentative plan: ${JSON.stringify(move.previousPlan ?? null)}`, "",
      `Updated tentative plan (unverified): ${JSON.stringify(move.plan)}`, "");
  }
  return lines.join("\n");
}


export async function rebuildReport(directory) {
  const dir = path.resolve(directory);
  const metadata = JSON.parse(await fs.readFile(path.join(dir, "metadata.json"), "utf8"));
  const events = (await fs.readFile(path.join(dir, "transcript.jsonl"), "utf8")).trim().split(/\r?\n/).filter(Boolean).map(JSON.parse);
  if (!events.some(event => event.type === "run_finished")) throw new Error("Only rebuild finished runs; the playtester may still be writing this report");
  const moves = events.filter(e => e.type === "move_accepted").map(e => ({ ...e,
    action: e.action ?? { label: e.publicEvent || JSON.stringify(e.move) } }));
  const reflections = events.filter(e => e.type === "reflection_received");
  const diagnostics = summarizeDiagnostics(events);
  const report = renderReport({ ...metadata, diagnostics }, moves, reflections);
  const file = path.join(dir, "report.md");
  const backup = path.join(dir, "report.original.md");
  try { await fs.copyFile(file, backup, constants.COPYFILE_EXCL); }
  catch (error) { if (error.code !== "EEXIST") throw error; }
  await fs.writeFile(`${file}.tmp`, report);
  await fs.rename(`${file}.tmp`, file);
  return { file, backup, diagnostics };
}

