import path from "node:path";
import { fileURLToPath } from "node:url";

export const projectDir = fileURLToPath(new URL("../../", import.meta.url));
export const shellDir = path.join(projectDir, "shell");
export const stylesDir = path.join(projectDir, "styles");
export const contractFile = path.join(projectDir, "contract.md");
