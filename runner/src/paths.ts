import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));

/** The `runner/` package directory. */
export const RUNNER_ROOT = path.resolve(HERE, "..");

/**
 * Every path the runner touches, resolved from the environment on each call
 * (not at import time) so tests and CI can point the runner at a temp dir.
 *
 * - `HQ_WORKSPACE` — where agents run: the repository that holds `.claude/`
 *   (agents, commands, skills). Defaults to the repo root.
 * - `HQ_DATA_DIR`  — where the runner writes run records, state and usage.
 *   Defaults to `<workspace>/data/hq`, which is gitignored: run output can
 *   contain anything an agent wrote, so it never lands in git by accident.
 * - `HQ_CONFIG`    — job catalog. Defaults to `runner/hq.config.yaml`, falling
 *   back to the committed `hq.config.example.yaml`.
 */
export function getPaths() {
  const workspace = path.resolve(process.env.HQ_WORKSPACE ?? path.join(RUNNER_ROOT, ".."));
  const dataDir = path.resolve(process.env.HQ_DATA_DIR ?? path.join(workspace, "data", "hq"));
  const localConfig = path.join(RUNNER_ROOT, "hq.config.yaml");
  const config =
    process.env.HQ_CONFIG ??
    (fs.existsSync(localConfig) ? localConfig : path.join(RUNNER_ROOT, "hq.config.example.yaml"));
  return {
    workspace,
    dataDir,
    config: path.resolve(config),
    runsDir: path.join(dataDir, "runs"),
    statePath: path.join(dataDir, "state.json"),
    /** One line per model run — append-only. See docs/data-format.md. */
    usagePath: path.join(dataDir, "usage.jsonl"),
    /** Notifications held by `notifyAfter` until their delivery time. */
    pendingNotifyPath: path.join(dataDir, "pending-notify.json"),
    /** Global kill switch: while this file exists, no job runs. */
    haltPath: path.join(dataDir, "HALT"),
    commandsDir: path.join(workspace, ".claude", "commands"),
  };
}

export function ensureDirs() {
  fs.mkdirSync(getPaths().runsDir, { recursive: true });
}
