import fs from "node:fs/promises";
import path from "node:path";
import { rulesPrompt, translatePrompt, repairPrompt } from "./prompts.js";
import { extractCode, repairUntilPlayable } from "./repair.js";
import { ensureProject, gameTitle, createVersion, setVersionStatus, outputsRoot } from "../shared/storage.js";
import { projectDir, contractFile } from "../shared/paths.js";

export async function generateGame({ idea = "a two-player capture game on a hexagonal board", rulesFile,
  request, maxRepairs = 5, outputRoot = outputsRoot, signal, onEvent = () => {}, validate } = {}) {
  if (!Number.isSafeInteger(maxRepairs) || maxRepairs < 0) throw new Error("MAX_REPAIRS must be a nonnegative integer.");
  signal?.throwIfAborted();
  const files = (await fs.readdir(path.join(projectDir, "examples"))).filter(f => f.endsWith(".js"));
  const examples = (await Promise.all(files.map(async f => `--- ${f} ---\n${await fs.readFile(path.join(projectDir, "examples", f), "utf8")}`))).join("\n\n") || "(none yet)";
  const contract = await fs.readFile(contractFile, "utf8");
  const ask = async (stage, prompt, input) => {
    signal?.throwIfAborted();
    onEvent({ type: "stage_started", stage });
    const response = await request({ stage, messages: await prompt.formatMessages(input) });
    signal?.throwIfAborted();
    return typeof response === "string" ? response : response.text;
  };
  const rules = rulesFile ? await fs.readFile(path.resolve(rulesFile), "utf8") : await ask("rules", rulesPrompt, { examples, idea });
  const gameProject = await ensureProject(gameTitle(rules), outputRoot);
  const outDir = await createVersion(gameProject, { kind: "generation" });
  try {
    const rulesPath = path.join(outDir, "rules.md");
    await fs.writeFile(rulesPath, rules);
    onEvent({ type: "rules_saved", stage: "rules", outDir, file: rulesPath, rules });
    const code = extractCode(await ask("code", translatePrompt, { examples, rules, contract }));
    onEvent({ type: "stage_started", stage: "validation", outDir });
    const { validation } = await repairUntilPlayable({ code, rules, examples, outDir, maxRepairs, signal, onEvent,
      validationOptions: { requireAgents: true }, ...(validate ? { validate } : {}),
      repair: input => ask("repair", repairPrompt, { ...input, contract }) });
    await setVersionStatus(outDir, "validated", { name: validation.name });
    onEvent({ type: "workflow_finished", stage: "complete", status: "validated", outDir });
    return { outDir, validation, site: path.join(outDir, "index.html") };
  } catch (error) {
    await setVersionStatus(outDir, "failed", { error: error.message });
    onEvent({ type: "workflow_failed", outDir, error: error.message });
    throw error;
  }
}
