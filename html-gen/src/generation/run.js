import fs from "node:fs/promises";
import path from "node:path";
import { clarifyPrompt, rulesPrompt, translatePrompt, repairPrompt } from "./prompts.js";
import { parseQuestions, formatPreferences } from "./clarify.js";
import { splitDesignNotes } from "./designNotes.js";
import {
  resolveStyle, styleMessages, formatStyle, noStyle, styleCachePath, imageDigest, readCachedGuide, writeCachedGuide,
} from "./style.js";
import { extractCode, repairUntilPlayable } from "./repair.js";
import { ensureProject, gameTitle, createVersion, setVersionStatus, outputsRoot } from "../shared/storage.js";
import { projectDir, contractFile, stylesDir } from "../shared/paths.js";

export async function generateGame({
  idea = "a two-player capture game on a hexagonal board",
  rulesFile,
  preferences,
  clarify,
  style: styleSpec,
  styleDir = stylesDir,
  styleRequest,
  request,
  maxRepairs = 5,
  outputRoot = outputsRoot,
  signal,
  onEvent = () => {},
  validate,
} = {}) {
  if (!Number.isSafeInteger(maxRepairs) || maxRepairs < 0) throw new Error("MAX_REPAIRS must be a nonnegative integer.");
  signal?.throwIfAborted();
  // STYLE=name[,name...] picks reference images in styles/ (checked now, so a typo fails before any API call).
  const styleFiles = await resolveStyle(styleSpec, styleDir);
  const files = (await fs.readdir(path.join(projectDir, "examples"))).filter(f => f.endsWith(".js"));
  const examples = (await Promise.all(files.map(async f => `--- ${f} ---\n${await fs.readFile(path.join(projectDir, "examples", f), "utf8")}`))).join("\n\n") || "(none yet)";
  const contract = await fs.readFile(contractFile, "utf8");

  const askMessages = async (stage, messages, requester = request) => {
    signal?.throwIfAborted();
    onEvent({ type: "stage_started", stage });
    const response = await requester({ stage, messages });
    signal?.throwIfAborted();
    return typeof response === "string" ? response : response.text;
  };
  const ask = async (stage, prompt, input, requester = request) =>
    askMessages(stage, await prompt.formatMessages(input), requester);

  let briefPreferences = preferences ?? formatPreferences([]);
  const rulesSource = rulesFile ? path.resolve(rulesFile) : null;
  if (!rulesSource && !preferences && clarify) {
    const questions = parseQuestions(await ask("clarify", clarifyPrompt, { idea }));
    if (questions.length) briefPreferences = formatPreferences(await clarify(questions));
    else onEvent({ type: "clarify_skipped", stage: "clarify" });
  }

  const rawRules = rulesSource
    ? await fs.readFile(rulesSource, "utf8")
    : await ask("rules", rulesPrompt, { examples, idea, preferences: briefPreferences });
  const { rules, notes: splitNotes } = splitDesignNotes(rawRules);
  const notes = splitNotes ?? (rulesSource
    ? await fs.readFile(path.join(path.dirname(rulesSource), "design-notes.md"), "utf8").catch(() => null)
    : null);

  const gameProject = await ensureProject(gameTitle(rules), outputRoot);
  const outDir = await createVersion(gameProject, { kind: "generation" });
  try {
    const rulesPath = path.join(outDir, "rules.md");
    await fs.writeFile(rulesPath, rules.endsWith("\n") ? rules : `${rules}\n`);
    let notesPath = null;
    if (notes) {
      notesPath = path.join(outDir, "design-notes.md");
      await fs.writeFile(notesPath, `${notes.trimEnd()}\n`);
    }
    const sourceLabel = file => (file.endsWith(".md") ? path.relative(projectDir, file) : path.basename(file));
    const answers = rulesSource
      ? `(not asked: rules reused from ${sourceLabel(rulesSource)})`
      : briefPreferences;
    const styleNote = styleFiles.length ? `\nArt style from: ${styleFiles.map(sourceLabel).join(", ")}\n` : "";
    await fs.writeFile(path.join(outDir, "brief.md"), `Idea: ${idea}\n\nAnswers:\n${answers}\n${styleNote}`);
    onEvent({ type: "rules_saved", stage: "rules", outDir, file: rulesPath, rules, notes, notesFile: notesPath });

    let style = noStyle;
    if (styleFiles.length) {
      const guides = [];
      for (const file of styleFiles.filter(f => f.endsWith(".md"))) guides.push(await fs.readFile(file, "utf8"));
      const images = styleFiles.filter(f => !f.endsWith(".md"));
      if (images.length) {
        const cachePath = styleCachePath(images);
        const digest = await imageDigest(images);
        let described = await readCachedGuide(cachePath, digest);
        if (described) {
          onEvent({ type: "style_cached", stage: "style", cachePath });
        } else {
          try {
            described = await askMessages("style", await styleMessages(images), styleRequest ?? request);
          } catch (error) {
            if (!/timed out/i.test(error.message)) {
              error.message += " (if the model cannot read images, set STYLE_MODEL to a vision model or use PROVIDER=gemini)";
            }
            throw error;
          }
          await writeCachedGuide(cachePath, digest, images, described);
          onEvent({ type: "style_cache_written", stage: "style", cachePath });
        }
        guides.push(described);
      }
      const guide = guides.join("\n\n").trim();
      const styleFile = path.join(outDir, "style.md");
      await fs.writeFile(styleFile, `${guide}\n`);
      style = formatStyle(guide, styleFiles);
      onEvent({ type: "style_saved", stage: "style", outDir, file: styleFile, guide });
    }

    const code = extractCode(await ask("code", translatePrompt, { examples, rules, contract, style }));
    onEvent({ type: "stage_started", stage: "validation", outDir });
    const { validation } = await repairUntilPlayable({
      code, rules, examples, outDir, maxRepairs, signal, onEvent,
      validationOptions: { requireAgents: true, requireTutorial: true },
      ...(validate ? { validate } : {}),
      repair: input => ask("repair", repairPrompt, { ...input, contract, style }),
    });
    await setVersionStatus(outDir, "validated", { name: validation.name });
    onEvent({ type: "workflow_finished", stage: "complete", status: "validated", outDir });
    return { outDir, validation, site: path.join(outDir, "index.html") };
  } catch (error) {
    await setVersionStatus(outDir, "failed", { error: error.message });
    onEvent({ type: "workflow_failed", outDir, error: error.message });
    throw error;
  }
}
