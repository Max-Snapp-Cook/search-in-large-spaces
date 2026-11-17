import path from "node:path";
import { organizeGame, directories } from "../shared/importLegacy.js";
import { outputsRoot, exists } from "../shared/storage.js";
import { runIfMain } from "./entry.js";
export async function main(args = process.argv.slice(2)) {
  if (args.length !== 1 || args[0] === "--help") {
    console.log("Usage: npm run organize -- <legacy-game-directory | --all>\nCopies old games into named projects with versions, plans, and playtests. Originals remain intact.");
    if (args[0] !== "--help") throw new Error("Supply one legacy game directory or --all");
    return;
  }
  const sources = args[0] === "--all" ? (await directories(outputsRoot)).filter(dir => /^\d{4}-\d\d-\d\dT/.test(path.basename(dir))) : [args[0]];
  for (const source of sources) {
    if (!await exists(path.join(source, "rules.md"))) continue;
    const result = await organizeGame(source);
    console.log(`${source} -> ${result.projectDir} (${result.imported} new entries)`);
  }
}
runIfMain(import.meta.url, main);
