import { buildReplayViewer } from "../playtesting/replay.js";
import { runIfMain } from "./entry.js";
export async function main(args = process.argv.slice(2)) {
  if (args.length !== 1 || args[0] === "--help") {
    console.log("Usage: npm run replay -- <match-directory | replay.json>\nCreates standalone replay.html; open it in a browser. No server or API key required.");
    if (args[0] !== "--help") process.exitCode = 1;
    return;
  }
  console.log(`Open in a browser: ${await buildReplayViewer(args[0])}`);
}
runIfMain(import.meta.url, main);
