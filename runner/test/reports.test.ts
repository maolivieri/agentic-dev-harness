import { describe, expect, it } from "vitest";
import { cadence, healthReport } from "../src/healthcheck.js";
import { tokenReport, tk } from "../src/token-report.js";
import { parseConfig, resolveJobs } from "../src/config.js";
import type { HqState } from "../src/state.js";
import type { UsageEntry } from "../src/usage.js";

const DAY = 86_400_000;
const NOW = Date.parse("2026-03-10T12:00:00.000Z");

describe("cadence", () => {
  it.each([
    ["0 9 * * *", "daily"],
    ["0 9 * * 1-5", "weekdays"],
    ["0 9 * * 1", "weekly"],
    ["0 9 1 * *", "monthly+"],
  ])("classifies %s as %s", (cron, label) => {
    expect(cadence(cron).label).toBe(label);
  });
});

describe("healthReport", () => {
  const jobs = resolveJobs(
    parseConfig(
      [
        "jobs:",
        "  fresh: { agent: a, run: echo, schedule: '0 9 * * *', enabled: true }",
        "  stale: { agent: a, run: echo, schedule: '0 9 * * *', enabled: true }",
        "  broken: { agent: a, run: echo, schedule: '0 9 * * *', enabled: true }",
        "  never: { agent: a, run: echo, schedule: '0 9 * * *', enabled: true }",
        "  off: { agent: a, run: echo, schedule: '0 9 * * *' }",
      ].join("\n"),
    ),
  );
  const at = (ms: number) => new Date(ms).toISOString();
  const state: HqState = {
    updatedAt: at(NOW),
    jobs: {
      fresh: { history: [], lastRun: { job: "fresh", startedAt: at(NOW - DAY / 2), status: "ok", trigger: "schedule" } },
      stale: { history: [], lastRun: { job: "stale", startedAt: at(NOW - 3 * DAY), status: "ok", trigger: "schedule" } },
      broken: { history: [], lastRun: { job: "broken", startedAt: at(NOW - DAY / 2), status: "failed", trigger: "schedule" } },
    },
  };

  it("flags stale, failed and never-run jobs, ignores disabled ones, and raises an alert", () => {
    const report = healthReport(jobs, state, NOW);
    expect(report.startsWith("<!--alert-->")).toBe(true);
    expect(report).toContain("4 scheduled jobs · 1 ok");
    expect(report).toContain("`stale` — daily, stale for **3d**");
    expect(report).toContain("`broken` — last run **failed**");
    expect(report).toContain("`never` — never ran");
    expect(report).not.toContain("`off`");
  });

  it("stays quiet when everything is fine", () => {
    const report = healthReport(jobs.filter((j) => j.id === "fresh"), state, NOW);
    expect(report).toContain("no problems");
    expect(report).not.toContain("<!--alert-->");
  });
});

describe("tokenReport", () => {
  const entry = (job: string, daysAgo: number, totalTokens: number, extra: Partial<UsageEntry> = {}): UsageEntry => ({
    ts: new Date(NOW - daysAgo * DAY).toISOString(),
    job,
    inputTokens: 0,
    outputTokens: 0,
    cacheCreationTokens: 0,
    cacheReadTokens: totalTokens / 2,
    totalTokens,
    costUsd: totalTokens / 100_000,
    models: ["claude-sonnet-5-5"],
    status: "ok",
    ...extra,
  });

  it("formats token counts", () => {
    expect([tk(999), tk(12_345), tk(1_234_567)]).toEqual(["999", "12k", "1.2M"]);
  });

  it("summarises the week, compares with the previous one and counts wasted runs", () => {
    const report = tokenReport(
      [
        entry("docs-writer", 1, 600_000),
        entry("triage-bot", 2, 400_000, { status: "timeout", models: ["claude-haiku-5-5"] }),
        entry("docs-writer", 9, 200_000), // previous week
      ],
      NOW,
    );
    expect(report).toContain("**1.0M** in 2 runs · $10.00");
    expect(report).toContain("**docs-writer** — 600k (60%) · 1 runs · 600k/run (+200% vs previous week)");
    expect(report).toContain("By model: sonnet 60% · haiku 40%");
    expect(report).toContain("Cache: 50%");
    expect(report).toContain("⚠️ 1 run failed or timed out and spent 400k (40%)");
  });

  it("says so when there is no data", () => {
    expect(tokenReport([], NOW)).toContain("no data for the week");
  });
});
