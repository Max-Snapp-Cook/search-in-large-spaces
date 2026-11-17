import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { loadEnvironment, generationSettings } from "../shared/models.js";
import { createGenerationRequester } from "../shared/requests.js";
import { generateGame } from "../generation/run.js";

export async function main(argv = process.argv.slice(2)) {
  loadEnvironment();
  const timeoutSeconds = Number(process.env.LLM_TIMEOUT ?? 1200);
  if (!Number.isFinite(timeoutSeconds) || timeoutSeconds <= 0) throw new Error("LLM_TIMEOUT must be a positive number of seconds.");
  const settings = generationSettings();
  const controller = new AbortController();
  const stop = () => controller.abort(new Error("Interrupted by user"));
  process.once("SIGINT", stop); process.once("SIGTERM", stop);
  try {
    const result = await generateGame({ idea: argv[0], rulesFile: process.env.RULES,
      maxRepairs: Number(process.env.MAX_REPAIRS ?? 5), signal: controller.signal,
      onEvent(event) {
        if (event.type === "stage_started") console.log(`Starting ${event.stage}...`);
        if (event.type === "rules_saved") console.log(`Rules saved to ${event.file}`);
        if (event.type === "validation_finished" && !event.validation.ok) console.log(`Attempt ${event.attempt} failed during ${event.validation.stage}.`);
      },
      request: createGenerationRequester(settings, { timeoutMs: timeoutSeconds * 1000, signal: controller.signal,
        onEvent(event) { if (event.type === "request_progress") console.log(`  ${Math.round(event.elapsedMs / 1000)}s, ${event.outputChars} characters received`); } }),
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
