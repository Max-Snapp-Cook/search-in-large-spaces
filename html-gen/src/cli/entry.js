import path from "node:path";
import { fileURLToPath } from "node:url";

export function runIfMain(url, main) {
  if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(url)) {
    Promise.resolve().then(() => main(process.argv.slice(2))).catch(error => {
      console.error(error.message); process.exitCode = 1;
    });
  }
}
