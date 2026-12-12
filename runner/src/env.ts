import fs from "node:fs";
import path from "node:path";
import { RUNNER_ROOT } from "./paths.js";

/** Minimal .env loader (no dependency): KEY=VALUE lines, # comments.
 *  Variables already set in the environment win over the file. */
export function loadEnv(file = path.join(RUNNER_ROOT, ".env")) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, "utf8").split("\n")) {
    if (line.trim().startsWith("#")) continue;
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2];
  }
}
