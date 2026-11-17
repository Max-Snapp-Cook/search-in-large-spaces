import { rebuildReport } from "../playtesting/report.js";
import { runIfMain } from "./entry.js";
export async function main(args = process.argv.slice(2)) {
  if (args.length !== 1) throw new Error("Usage: npm run playtest:report -- <match-directory>");
  const result = await rebuildReport(args[0]);
  console.log(`Report: ${result.file}\nOriginal preserved: ${result.backup}`);
}
runIfMain(import.meta.url, main);
