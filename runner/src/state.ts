import fs from "node:fs";
import path from "node:path";
import { getPaths, ensureDirs } from "./paths.js";
import type { Usage } from "./usage.js";

export type RunStatus = "running" | "ok" | "failed" | "timeout" | "halted" | "skipped";

export interface RunRecord {
  job: string;
  startedAt: string;
  finishedAt?: string;
  durationSec?: number;
  status: RunStatus;
  exitCode?: number | null;
  trigger: "schedule" | "manual" | "watch";
  outputFile?: string;
  summary?: string;
  /** Token usage of the run. Absent for `run:` (shell) jobs and when the CLI
   *  returned no JSON envelope. Full history lives in `usage.jsonl`. */
  usage?: Usage;
}

export interface HqState {
  updatedAt: string;
  jobs: Record<string, { lastRun?: RunRecord; history: RunRecord[] }>;
}

/** Runs kept per job in state.json. Long-term history is usage.jsonl. */
export const HISTORY_LIMIT = 50;

export function readState(): HqState {
  try {
    return JSON.parse(fs.readFileSync(getPaths().statePath, "utf8"));
  } catch {
    return { updatedAt: new Date().toISOString(), jobs: {} };
  }
}

function writeState(state: HqState) {
  ensureDirs();
  const { statePath } = getPaths();
  state.updatedAt = new Date().toISOString();
  const tmp = statePath + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2));
  fs.renameSync(tmp, statePath); // atomic replace
}

export function recordRun(run: RunRecord) {
  const state = readState();
  const entry = state.jobs[run.job] ?? { history: [] };
  // Replace an in-flight record for the same start, otherwise prepend.
  entry.history = entry.history.filter((r) => r.startedAt !== run.startedAt);
  entry.history.unshift(run);
  entry.history = entry.history.slice(0, HISTORY_LIMIT);
  entry.lastRun = entry.history[0];
  state.jobs[run.job] = entry;
  writeState(state);
}

/** Persist the agent's output as the run's markdown record. */
export function writeRunOutput(job: string, startedAt: string, output: string): string {
  const dir = path.join(getPaths().runsDir, job);
  fs.mkdirSync(dir, { recursive: true });
  const stamp = startedAt.replace(/[:.]/g, "-");
  const file = path.join(dir, `${stamp}.md`);
  fs.writeFileSync(file, output);
  return file;
}

/** First non-empty line of the output, trimmed — a one-line run summary. */
export function summarize(output: string): string {
  const line = output
    .split("\n")
    .map((l) => l.replace(/^#+\s*/, "").trim())
    .find((l) => l.length > 0);
  return (line ?? "").slice(0, 200);
}
