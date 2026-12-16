import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { main, parseAutonomyAnswer, usesPlaywright } from "../src/cli.mjs";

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

describe("usesPlaywright", () => {
  it("finds Playwright in devDependencies", () => {
    fs.writeFileSync(path.join(target, "package.json"), JSON.stringify({ devDependencies: { "@playwright/test": "^1" } }));
    expect(usesPlaywright(target)).toBe(true);
  });

  it("is false without Playwright or without a package.json", () => {
    expect(usesPlaywright(target)).toBe(false);
    fs.writeFileSync(path.join(target, "package.json"), JSON.stringify({ devDependencies: { vitest: "^3" } }));
    expect(usesPlaywright(target)).toBe(false);
  });

  it("is false for a broken package.json", () => {
    fs.writeFileSync(path.join(target, "package.json"), "{");
    expect(usesPlaywright(target)).toBe(false);
  });

  it("makes init suggest HARNESS_BROWSERS", async () => {
    fs.writeFileSync(path.join(target, "package.json"), JSON.stringify({ devDependencies: { "@playwright/test": "^1" } }));
    const log = vi.mocked(console.log);
    expect(await main(["init", target, "--autonomy", "auto"], { interactive: false })).toBe(0);
    expect(log.mock.calls.flat().join("\n")).toContain("gh variable set HARNESS_BROWSERS --body chromium");
  });
});
