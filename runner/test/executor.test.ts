import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { runJob } from "../src/executor.js";
import { parseConfig, resolveJobs, type ResolvedJob } from "../src/config.js";
import { readState } from "../src/state.js";
import { readUsage } from "../src/usage.js";
import { getPaths } from "../src/paths.js";
import { FAKE_CLAUDE, useTempDirs } from "./helpers.js";

function job(yaml: string): ResolvedJob {
  return resolveJobs(parseConfig(`jobs:\n  j:\n${yaml}`))[0];
}

describe("runJob (end to end, fake CLI)", () => {
  const dirs = useTempDirs();

  it("runs a command job, records the output and appends usage", async () => {
    process.env.HQ_CLAUDE_BIN = FAKE_CLAUDE;
    const argsFile = path.join(dirs.workspace, "args.json");
    process.env.FAKE_CLAUDE_ARGS_FILE = argsFile;

    const record = await runJob(job("    agent: docs\n    persona: Ada\n    command: /hello\n"), "manual");

    expect(record.status).toBe("ok");
    expect(fs.readFileSync(record.outputFile!, "utf8")).toContain("Ran /hello");
    expect(JSON.parse(fs.readFileSync(argsFile, "utf8"))).toEqual(
      expect.arrayContaining(["--permission-mode", "acceptEdits", "--output-format", "json"]),
    );
    const [usage] = readUsage();
    expect(usage).toMatchObject({ job: "j", agent: "docs", persona: "Ada", status: "ok", totalTokens: 10040 });
  });

  it("retries a failed command once and records no usage", async () => {
    process.env.HQ_CLAUDE_BIN = FAKE_CLAUDE;
    process.env.FAKE_CLAUDE_EXIT = "2";
    const record = await runJob(job("    agent: docs\n    command: /hello\n"), "manual");
    expect(record.status).toBe("failed");
    expect(readState().jobs.j.history).toHaveLength(2);
    expect(fs.readFileSync(record.outputFile!, "utf8")).toContain("simulated failure");
    expect(readUsage()).toEqual([]);
  });

  it("runs a shell job without touching usage.jsonl", async () => {
    const record = await runJob(job('    agent: ops\n    run: echo "workspace=$HQ_WORKSPACE"\n'), "manual");
    expect(record.status).toBe("ok");
    expect(record.summary).toBe(`workspace=${dirs.workspace}`);
    expect(readUsage()).toEqual([]);
  });

  it("does nothing while the HALT file exists", async () => {
    fs.mkdirSync(getPaths().dataDir, { recursive: true });
    fs.writeFileSync(getPaths().haltPath, "");
    const record = await runJob(job("    agent: ops\n    run: echo hi\n"), "manual");
    expect(record.status).toBe("halted");
  });

  it("skips a scheduled run when the precheck says there is nothing to do", async () => {
    const j = job("    agent: ops\n    run: echo hi\n    precheck: exit 1\n");
    expect((await runJob(j, "schedule")).status).toBe("skipped");
    // A manual trigger is an explicit request: the precheck does not apply.
    expect((await runJob(j, "manual")).status).toBe("ok");
  });

  it("marks a run that exceeds its timeout", async () => {
    const j = { ...job("    agent: ops\n    run: sleep 5\n"), timeoutMinutes: 0.01 };
    expect((await runJob(j, "manual")).status).toBe("timeout");
  });
});
