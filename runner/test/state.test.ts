import { describe, expect, it } from "vitest";
import { HISTORY_LIMIT, readState, recordRun, summarize } from "../src/state.js";
import { useTempDirs } from "./helpers.js";

describe("summarize", () => {
  it("returns the first non-empty line without heading marks", () => {
    expect(summarize("\n\n## Done: 3 files\nmore")).toBe("Done: 3 files");
  });
  it("caps the length at 200", () => {
    expect(summarize("x".repeat(500))).toHaveLength(200);
  });
});

describe("recordRun", () => {
  useTempDirs();

  it("replaces the in-flight record of the same run", () => {
    const startedAt = "2026-01-01T00:00:00.000Z";
    recordRun({ job: "a", startedAt, status: "running", trigger: "manual" });
    recordRun({ job: "a", startedAt, status: "ok", trigger: "manual" });
    const entry = readState().jobs.a;
    expect(entry.history).toHaveLength(1);
    expect(entry.lastRun?.status).toBe("ok");
  });

  it(`keeps at most ${HISTORY_LIMIT} runs per job, newest first`, () => {
    for (let i = 0; i < HISTORY_LIMIT + 5; i++) {
      recordRun({ job: "a", startedAt: new Date(i * 1000).toISOString(), status: "ok", trigger: "schedule" });
    }
    const { history, lastRun } = readState().jobs.a;
    expect(history).toHaveLength(HISTORY_LIMIT);
    expect(lastRun?.startedAt).toBe(new Date((HISTORY_LIMIT + 4) * 1000).toISOString());
  });
});
