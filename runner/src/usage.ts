/**
 * Per-run token accounting.
 *
 * The runner invokes `claude -p --output-format json`, which returns — besides
 * the text — what that run consumed. Without this there is no answer to
 * "which job is eating the tokens?": the run record keeps what the agent
 * WROTE, not what it SPENT.
 *
 * Source of the numbers: `modelUsage`, not the top-level `usage`. The
 * top-level `usage` describes only the LAST message of the run; on a 12-turn
 * run it under-reports by an order of magnitude. `modelUsage` aggregates the
 * whole run per model, subagents included, and matches the bill.
 *
 * History lives in `usage.jsonl` — append-only, one line per run. The schema
 * is documented in docs/data-format.md and is what the Agent Ops dashboard
 * reads.
 */
import fs from "node:fs";
import { getPaths, ensureDirs } from "./paths.js";

export interface Usage {
  inputTokens: number;
  outputTokens: number;
  cacheCreationTokens: number;
  cacheReadTokens: number;
  /** Sum of the four above — the number that answers "who spent the most". */
  totalTokens: number;
  costUsd?: number;
  numTurns?: number;
  /** Models used in the run, from the one that consumed most to least. */
  models?: string[];
}

export interface UsageEntry extends Usage {
  ts: string;
  job: string;
  agent?: string;
  persona?: string;
  trigger?: string;
  status?: string;
  durationSec?: number;
}

interface ModelUsage {
  inputTokens?: number;
  outputTokens?: number;
  cacheReadInputTokens?: number;
  cacheCreationInputTokens?: number;
  costUSD?: number;
}

/**
 * Extract text + usage from the stdout of `claude -p --output-format json`.
 *
 * Fails towards NOT LOSING THE RUN: stdout that is not the JSON envelope (old
 * CLI, crash before the result, ignored flag) comes back as plain text with
 * `usage` undefined. An incomplete token report is a small problem; a run
 * whose output disappears is not.
 */
export function parseClaudeResult(stdout: string): { text: string; usage?: Usage } {
  const trimmed = stdout.trim();
  if (!trimmed.startsWith("{")) return { text: stdout };

  let json: Record<string, unknown>;
  try {
    json = JSON.parse(trimmed);
  } catch {
    return { text: stdout };
  }
  if (json.type !== "result") return { text: stdout };

  const text = typeof json.result === "string" ? json.result : stdout;
  const byModel = (json.modelUsage ?? {}) as Record<string, ModelUsage>;
  const entries = Object.entries(byModel);

  const usage: Usage = {
    inputTokens: 0,
    outputTokens: 0,
    cacheCreationTokens: 0,
    cacheReadTokens: 0,
    totalTokens: 0,
    costUsd: typeof json.total_cost_usd === "number" ? json.total_cost_usd : undefined,
    numTurns: typeof json.num_turns === "number" ? json.num_turns : undefined,
  };

  if (entries.length > 0) {
    for (const [, m] of entries) {
      usage.inputTokens += m.inputTokens ?? 0;
      usage.outputTokens += m.outputTokens ?? 0;
      usage.cacheCreationTokens += m.cacheCreationInputTokens ?? 0;
      usage.cacheReadTokens += m.cacheReadInputTokens ?? 0;
    }
    usage.models = entries
      .sort((a, b) => tokensOf(b[1]) - tokensOf(a[1]))
      .map(([name]) => name);
  } else {
    // No modelUsage (older CLI): the top-level `usage` is all there is.
    const u = (json.usage ?? {}) as Record<string, number>;
    usage.inputTokens = u.input_tokens ?? 0;
    usage.outputTokens = u.output_tokens ?? 0;
    usage.cacheCreationTokens = u.cache_creation_input_tokens ?? 0;
    usage.cacheReadTokens = u.cache_read_input_tokens ?? 0;
  }
  usage.totalTokens =
    usage.inputTokens + usage.outputTokens + usage.cacheCreationTokens + usage.cacheReadTokens;

  return { text, usage };
}

function tokensOf(m: ModelUsage): number {
  return (
    (m.inputTokens ?? 0) +
    (m.outputTokens ?? 0) +
    (m.cacheCreationInputTokens ?? 0) +
    (m.cacheReadInputTokens ?? 0)
  );
}

/** Append one line to usage.jsonl. Never fails the run. */
export function appendUsage(entry: UsageEntry) {
  try {
    ensureDirs();
    fs.appendFileSync(getPaths().usagePath, JSON.stringify(entry) + "\n");
  } catch (err) {
    console.error("[usage] could not record usage:", err);
  }
}

/** Read the usage log, optionally only entries at or after `sinceMs`. */
export function readUsage(sinceMs = 0): UsageEntry[] {
  let raw: string;
  try {
    raw = fs.readFileSync(getPaths().usagePath, "utf8");
  } catch {
    return [];
  }
  const out: UsageEntry[] = [];
  for (const line of raw.split("\n")) {
    if (!line.trim()) continue;
    try {
      const e = JSON.parse(line) as UsageEntry;
      if (Date.parse(e.ts) >= sinceMs) out.push(e);
    } catch {
      /* line truncated by a concurrent write — skipping beats aborting */
    }
  }
  return out;
}
