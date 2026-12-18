import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { parse } from "yaml";
import { KIT_DIR, SEED_FILES, init, listFiles, mergeSettings, patchClaudeMd } from "../src/init.mjs";

let target: string;
beforeEach(() => {
  target = fs.mkdtempSync(path.join(os.tmpdir(), "harness-init-"));
});
afterEach(() => {
  fs.rmSync(target, { recursive: true, force: true });
});

const read = (rel: string) => fs.readFileSync(path.join(target, rel), "utf8");
const put = (rel: string, content: string) => {
  fs.mkdirSync(path.dirname(path.join(target, rel)), { recursive: true });
  fs.writeFileSync(path.join(target, rel), content);
};
const actionOf = (results: { file: string; action: string }[], file: string) =>
  results.find((r) => r.file === file)?.action;

describe("init", () => {
  it("installs every kit file into an empty repository", () => {
    const results = init({ target });
    const kitFiles = listFiles(KIT_DIR);
    expect(results.map((r) => r.file)).toEqual(kitFiles);
    expect(results.every((r) => r.action === "created")).toBe(true);
    for (const rel of kitFiles) expect(fs.existsSync(path.join(target, rel))).toBe(true);
  });

  it("ships the parts of the harness agents rely on", () => {
    const files = listFiles(KIT_DIR);
    for (const rel of [
      "CLAUDE.md",
      ".claude/settings.json",
      ".claude/skills/refine-ticket/SKILL.md",
      ".claude/skills/implement-ticket/SKILL.md",
      ".claude/skills/review-pr/SKILL.md",
      ".claude/skills/write-adr/SKILL.md",
      ".claude/agents/refiner.md",
      ".claude/agents/implementer.md",
      ".claude/agents/reviewer.md",
      "harness/HARNESS.md",
      "harness/constitution.md",
      ".github/ISSUE_TEMPLATE/ticket.yml",
      ".github/pull_request_template.md",
      ".github/workflows/agents.yml",
    ]) {
      expect(files).toContain(rel.split("/").join(path.sep));
    }
  });

  it("points the caller workflow at the chosen repository and ref", () => {
    init({ target, repo: "acme/harness", ref: "v2" });
    const text = read(".github/workflows/agents.yml");
    expect(text).not.toContain("__HARNESS_");
    const wf = parse(text);
    for (const job of ["refine", "implement", "review"]) {
      expect(wf.jobs[job].uses).toBe(`acme/harness/.github/workflows/agent-${job}.yml@v2`);
    }
  });

  it("is idempotent", () => {
    init({ target });
    const second = init({ target });
    expect(second.every((r) => r.action === "unchanged")).toBe(true);
  });

  it("writes nothing on a dry run", () => {
    const results = init({ target, dryRun: true });
    expect(results.every((r) => r.action === "created")).toBe(true);
    expect(fs.readdirSync(target)).toEqual([]);
  });

  it("adds the harness import to an existing CLAUDE.md, once", () => {
    put("CLAUDE.md", "# My project\n\nRun `make test`.\n");
    expect(actionOf(init({ target }), "CLAUDE.md")).toBe("patched");
    expect(read("CLAUDE.md")).toBe(
      "# My project\n\nRun `make test`.\n\n## Agentic harness\n\n@harness/HARNESS.md\n",
    );
    expect(actionOf(init({ target }), "CLAUDE.md")).toBe("unchanged");
  });

  it("merges the kit's permission rules into existing settings", () => {
    const settings = path.join(".claude", "settings.json");
    put(settings, JSON.stringify({ model: "x", permissions: { allow: ["Bash(make test)"] } }));
    expect(actionOf(init({ target }), settings)).toBe("merged");
    const merged = JSON.parse(read(settings));
    expect(merged.model).toBe("x");
    expect(merged.permissions.allow[0]).toBe("Bash(make test)");
    expect(merged.permissions.allow).toContain("Bash(gh pr view:*)");
    expect(merged.permissions.deny).toContain("Bash(gh pr merge:*)");
    expect(actionOf(init({ target }), settings)).toBe("unchanged");
  });

  it("keeps files that differ unless forced", () => {
    const rel = path.join("harness", "constitution.md");
    put(rel, "local rules\n");
    expect(actionOf(init({ target }), rel)).toBe("skipped");
    expect(read(rel)).toBe("local rules\n");
    expect(actionOf(init({ target, force: true }), rel)).toBe("overwritten");
    expect(read(rel)).not.toBe("local rules\n");
  });

  it("never overwrites project-owned seed files, even with --force", () => {
    for (const rel of SEED_FILES) put(rel, "project notes\n");
    const results = init({ target, force: true });
    for (const rel of SEED_FILES) {
      expect(actionOf(results, rel)).toBe("skipped");
      expect(read(rel)).toBe("project notes\n");
    }
  });

  it("rejects a target that is not a directory", () => {
    expect(() => init({ target: path.join(target, "missing") })).toThrow(/not a directory/);
  });
});

describe("patchClaudeMd", () => {
  it("separates the section from text without a trailing newline", () => {
    expect(patchClaudeMd("# X")).toBe("# X\n\n## Agentic harness\n\n@harness/HARNESS.md\n");
  });
});

describe("mergeSettings", () => {
  it("reports invalid JSON clearly", () => {
    expect(() => mergeSettings("{nope", "{}")).toThrow(/not valid JSON/);
  });
});

describe("autonomy", () => {
  it("renders the chosen level as the default in the caller workflow", () => {
    init({ target, autonomy: "full" });
    const text = read(".github/workflows/agents.yml");
    expect(text).not.toContain("__AUTONOMY__");
    expect(text).toContain("(vars.HARNESS_AUTONOMY || 'full')");
  });

  it("defaults to gated", () => {
    init({ target });
    expect(read(".github/workflows/agents.yml")).toContain("(vars.HARNESS_AUTONOMY || 'gated')");
  });

  it("rejects an unknown level before writing anything", () => {
    expect(() => init({ target, autonomy: "yolo" })).toThrow(/autonomy must be one of/);
    expect(fs.readdirSync(target)).toEqual([]);
  });
});

describe("mergeSettings retired rules", () => {
  const kit = JSON.stringify({ permissions: { deny: ["Read(./.env)", "Read(./.env.local)"] } });

  it("drops a rule an older kit wrote and keeps the project's own", () => {
    const existing = JSON.stringify({ permissions: { deny: ["Read(./.env)", "Read(./.env.*)", "Read(/data/**)"] } });
    const merged = JSON.parse(mergeSettings(existing, kit)!);
    expect(merged.permissions.deny).toEqual(["Read(./.env)", "Read(/data/**)", "Read(./.env.local)"]);
  });

  it("reports no change when nothing is retired or added", () => {
    const existing = JSON.stringify({ permissions: { deny: ["Read(./.env)", "Read(./.env.local)"] } });
    expect(mergeSettings(existing, kit)).toBeNull();
  });

  it("lets agents read .env.example but not files with secrets", () => {
    const deny: string[] = JSON.parse(fs.readFileSync(path.join(KIT_DIR, ".claude/settings.json"), "utf8")).permissions.deny;
    expect(deny).not.toContain("Read(./.env.*)");
    expect(deny.some((r) => r.includes(".env.example"))).toBe(false);
    for (const f of [".env", ".env.local", ".env.production"]) expect(deny).toContain(`Read(./${f})`);
  });
});
