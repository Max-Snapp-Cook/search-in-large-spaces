import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { loadEnvironment, generationSettings, styleSettings } from "../shared/models.js";
import { createGenerationRequester } from "../shared/requests.js";
import { askQuestions } from "../generation/clarify.js";
import { generateGame } from "../generation/run.js";

function wantsQuestions() {
  if (/^(0|false|no)$/i.test(process.env.CLARIFY ?? "")) return false;
  return Boolean(process.stdin.isTTY);
}

export async function main(argv = process.argv.slice(2)) {
  loadEnvironment();
  const timeoutSeconds = Number(process.env.LLM_TIMEOUT ?? 1200);
  if (!Number.isFinite(timeoutSeconds) || timeoutSeconds <= 0) throw new Error("LLM_TIMEOUT must be a positive number of seconds.");
  const streamRetries = Number(process.env.LLM_STREAM_RETRIES ?? 3);
  if (!Number.isSafeInteger(streamRetries) || streamRetries < 0) throw new Error("LLM_STREAM_RETRIES must be a nonnegative integer.");
  const settings = generationSettings();
  const visionSettings = process.env.STYLE_MODEL ? styleSettings() : settings;
  const controller = new AbortController();
  const stop = () => controller.abort(new Error("Interrupted by user"));
  process.once("SIGINT", stop); process.once("SIGTERM", stop);
  const makeRequester = (requesterSettings) => createGenerationRequester(requesterSettings, {
    timeoutMs: timeoutSeconds * 1000,
    streamRetries,
    signal: controller.signal,
    onEvent(event) {
      if (event.type === "request_progress") console.log(`  ${Math.round(event.elapsedMs / 1000)}s, ${event.outputChars} characters received`);
      if (event.type === "request_retrying") {
        const plan = event.keptChars ? `Keeping ${event.keptChars} characters and continuing from there` : "Retrying";
        console.log(`${requesterSettings.model} failed mid-reply (${event.error}). ${plan} in ${Math.round(event.waitMs / 1000)}s (${event.attempt}/${event.maxRetries})...`);
      }
    },
  });
  try {
    const result = await generateGame({
      idea: argv[0],
      rulesFile: process.env.RULES,
      style: process.env.STYLE,
      clarify: wantsQuestions() ? async (questions) => askQuestions(questions) : undefined,
      maxRepairs: Number(process.env.MAX_REPAIRS ?? 5),
      signal: controller.signal,
      onEvent(event) {
        if (event.type === "stage_started") console.log(`Starting ${event.stage}...`);
        if (event.type === "clarify_skipped") console.log("No design questions; the idea is specific enough.");
        if (event.type === "rules_saved") {
          console.log(`Rules saved to ${event.file}`);
          if (event.notesFile) console.log(`Design notes saved to ${event.notesFile}`);
        }
        if (event.type === "style_cached") console.log(`Using saved style guide ${path.relative(process.cwd(), event.cachePath)}`);
        if (event.type === "style_cache_written") console.log(`Style guide saved to ${path.relative(process.cwd(), event.cachePath)}`);
        if (event.type === "style_saved") console.log(`Art style saved to ${event.file}`);
        if (event.type === "validation_finished" && !event.validation.ok) console.log(`Attempt ${event.attempt} failed during ${event.validation.stage}.`);
      },
      request: makeRequester(settings),
      styleRequest: process.env.STYLE_MODEL ? makeRequester(visionSettings) : undefined,
    });
    if (result.validation.stats) console.log("Random playout stats:", result.validation.stats);
    console.log(`Validated game saved to ${result.outDir} (open index.html to play)`);
    if (!/^(0|false|no)$/i.test(process.env.OPEN_GAME ?? "")) {
      const [command, args] = process.platform === "darwin" ? ["open", [result.site]]
        : process.platform === "win32" ? ["cmd", ["/c", "start", "", result.site]] : ["xdg-open", [result.site]];
      spawn(command, args, { detached: true, stdio: "ignore", windowsHide: true })
        .on("error", () => console.log(`Open ${result.site} in a browser to play.`)).unref();
    }
    return result;
  } finally { process.removeListener("SIGINT", stop); process.removeListener("SIGTERM", stop); }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch(error => { console.error(error.message); process.exitCode = 1; });
