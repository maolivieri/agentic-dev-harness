import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { appendUsage, parseClaudeResult, readUsage } from "../src/usage.js";
import { getPaths } from "../src/paths.js";
import { useTempDirs } from "./helpers.js";

const envelope = (extra: Record<string, unknown>) =>
  JSON.stringify({ type: "result", result: "done", num_turns: 4, total_cost_usd: 0.5, ...extra });

describe("parseClaudeResult", () => {
  it("sums modelUsage across models and orders models by consumption", () => {
    const { text, usage } = parseClaudeResult(
      envelope({
        usage: { input_tokens: 1, output_tokens: 1 }, // last message only — must be ignored
        modelUsage: {
          "claude-haiku-5-5": { inputTokens: 10, outputTokens: 5 },
          "claude-sonnet-5-5": {
            inputTokens: 100,
            outputTokens: 50,
            cacheReadInputTokens: 1000,
            cacheCreationInputTokens: 20,
          },
        },
      }),
    );
    expect(text).toBe("done");
    expect(usage).toEqual({
      inputTokens: 110,
      outputTokens: 55,
      cacheCreationTokens: 20,
      cacheReadTokens: 1000,
      totalTokens: 1185,
      costUsd: 0.5,
      numTurns: 4,
      models: ["claude-sonnet-5-5", "claude-haiku-5-5"],
    });
  });

  it("falls back to top-level usage when modelUsage is missing", () => {
    const { usage } = parseClaudeResult(
      envelope({ usage: { input_tokens: 7, output_tokens: 3, cache_read_input_tokens: 2 } }),
    );
    expect(usage?.totalTokens).toBe(12);
    expect(usage?.models).toBeUndefined();
  });

  it.each([
    ["plain text", "just text"],
    ["broken JSON", "{ not json"],
    ["JSON that is not a result", JSON.stringify({ type: "system" })],
  ])("keeps the output and drops usage for %s", (_label, stdout) => {
    expect(parseClaudeResult(stdout)).toEqual({ text: stdout });
  });
});

describe("usage.jsonl", () => {
  useTempDirs();

  it("appends one line per run and reads it back, filtered by time", () => {
    const base = { inputTokens: 1, outputTokens: 1, cacheCreationTokens: 0, cacheReadTokens: 0, totalTokens: 2 };
    appendUsage({ ...base, ts: "2026-01-01T00:00:00.000Z", job: "old" });
    appendUsage({ ...base, ts: "2026-02-01T00:00:00.000Z", job: "new" });
    expect(readUsage().map((e) => e.job)).toEqual(["old", "new"]);
    expect(readUsage(Date.parse("2026-01-15")).map((e) => e.job)).toEqual(["new"]);
  });

  it("skips a truncated line instead of failing", () => {
    const { usagePath } = getPaths();
    fs.mkdirSync(getPaths().dataDir, { recursive: true });
    fs.writeFileSync(usagePath, '{"ts":"2026-01-01T00:00:00Z","job":"a","totalTokens":1}\n{"ts":"20');
    expect(readUsage()).toHaveLength(1);
  });

  it("returns an empty list when the file does not exist", () => {
    expect(readUsage()).toEqual([]);
  });
});
