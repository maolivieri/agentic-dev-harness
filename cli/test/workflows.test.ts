// Guardrails on the reusable agent workflows. These run in CI without calling
// a model: they fail if a change widens what an agent may do.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const WORKFLOWS = ["agent-refine", "agent-implement", "agent-review"];

type Step = { uses?: string; with?: Record<string, string>; run?: string };
type Workflow = {
  on: Record<string, unknown>;
  permissions: unknown;
  jobs: Record<string, { permissions: Record<string, string>; "timeout-minutes": unknown; steps: Step[] }>;
};

const load = (name: string) => {
  const text = fs.readFileSync(path.join(ROOT, ".github", "workflows", `${name}.yml`), "utf8");
  return { text, wf: parse(text) as Workflow };
};
const actionStep = (wf: Workflow) =>
  Object.values(wf.jobs)[0].steps.find((s) => s.uses?.startsWith("anthropics/claude-code-action@"))!;

describe.each(WORKFLOWS)("%s", (name) => {
  const { text, wf } = load(name);
  const job = Object.values(wf.jobs)[0];
  const step = actionStep(wf);
  const args = step.with!.claude_args;

  it("is only callable from another workflow", () => {
    expect(Object.keys(wf.on)).toEqual(["workflow_call"]);
  });

  it("starts from no permissions and has a timeout", () => {
    expect(wf.permissions).toEqual({});
    expect(job["timeout-minutes"]).toBeDefined();
  });

  it("never runs without permission checks", () => {
    expect(text).not.toMatch(/bypassPermissions|dangerously-skip-permissions|pull_request_target/);
    expect(text).not.toMatch(/secrets: inherit/);
    expect(step.with!.show_full_output).toBeUndefined();
  });

  it("can never merge or approve", () => {
    expect(args).toContain("Bash(gh pr merge:*)");
    if (name !== "agent-refine") expect(args).toContain("Bash(gh pr review:*)");
    expect(args).toContain("Bash(gh api:*)");
  });

  it("caps the run", () => {
    expect(args).toMatch(/--max-turns \$\{\{ inputs\.max_turns \}\}/);
  });

  it("accepts a subscription token or an API key", () => {
    expect(step.with!.claude_code_oauth_token).toContain("secrets.CLAUDE_CODE_OAUTH_TOKEN");
    expect(step.with!.anthropic_api_key).toContain("secrets.ANTHROPIC_API_KEY");
  });
});

describe("read-only agents", () => {
  it.each(["agent-refine", "agent-review"])("%s cannot edit files or push", (name) => {
    const { wf } = load(name);
    const job = Object.values(wf.jobs)[0];
    expect(job.permissions.contents).toBe("read");
    const args = actionStep(wf).with!.claude_args;
    expect(args).toMatch(/--disallowedTools "Edit,Write,/);
    expect(args).toContain("Bash(git push:*)");
  });
});

describe("agent-implement", () => {
  const { wf } = load("agent-implement");
  const args = actionStep(wf).with!.claude_args;

  it("uses acceptEdits, not a wider mode", () => {
    expect(args).toContain("--permission-mode acceptEdits");
  });

  it("cannot force-push, push the default branch or edit CI and agent config", () => {
    for (const rule of [
      "Bash(git push --force:*)",
      "Bash(git push -f:*)",
      "Bash(git push origin main:*)",
      "Edit(.github/**)",
      "Edit(.claude/**)",
      "Edit(harness/constitution.md)",
    ]) {
      expect(args).toContain(rule);
    }
  });
});

describe("kit caller workflow", () => {
  const text = fs.readFileSync(path.join(ROOT, "kit", ".github", "workflows", "agents.yml"), "utf8");
  const wf = parse(text) as { on: Record<string, unknown>; jobs: Record<string, { if: string; uses: string }> };

  it("calls each reusable workflow and only on label or pull request events", () => {
    expect(Object.keys(wf.on).sort()).toEqual(["issues", "pull_request"]);
    for (const name of ["refine", "implement", "review"]) {
      expect(wf.jobs[name].uses).toBe(`__HARNESS_REPO__/.github/workflows/agent-${name}.yml@__HARNESS_REF__`);
    }
    expect(wf.jobs.refine.if).toContain("'agent:refine'");
    expect(wf.jobs.implement.if).toContain("'agent:implement'");
  });

  it("passes only the two model credentials", () => {
    expect(text).not.toMatch(/secrets: inherit/);
  });
});
