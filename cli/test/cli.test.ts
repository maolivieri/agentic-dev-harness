import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { main, parseAutonomyAnswer } from "../src/cli.mjs";

let target: string;
beforeEach(() => {
  target = fs.mkdtempSync(path.join(os.tmpdir(), "harness-cli-"));
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(target, { recursive: true, force: true });
});

describe("parseAutonomyAnswer", () => {
  it.each([
    ["", "gated"],
    ["1", "gated"],
    ["2", "auto"],
    [" 3 ", "full"],
    ["AUTO", "auto"],
    ["full", "full"],
  ])("%j → %s", (answer, level) => {
    expect(parseAutonomyAnswer(answer)).toBe(level);
  });

  it.each(["4", "0", "yolo"])("rejects %j", (answer) => {
    expect(parseAutonomyAnswer(answer)).toBeUndefined();
  });
});

describe("main", () => {
  it("installs with --autonomy without asking", async () => {
    expect(await main(["init", target, "--autonomy", "auto"], { interactive: false })).toBe(0);
    const wf = fs.readFileSync(path.join(target, ".github/workflows/agents.yml"), "utf8");
    expect(wf).toContain("(vars.HARNESS_AUTONOMY || 'auto')");
  });

  it("falls back to gated when not interactive", async () => {
    expect(await main(["init", target], { interactive: false })).toBe(0);
    const wf = fs.readFileSync(path.join(target, ".github/workflows/agents.yml"), "utf8");
    expect(wf).toContain("(vars.HARNESS_AUTONOMY || 'gated')");
  });

  it("rejects an option without a value", async () => {
    expect(await main(["init", target, "--autonomy"], { interactive: false })).toBe(1);
  });
});
