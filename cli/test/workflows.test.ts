// Guardrails on the reusable agent workflows. These run in CI without calling
// a model: they fail if a change widens what an agent may do.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const WORKFLOWS = ["agent-refine", "agent-implement", "agent-review", "agent-fix"];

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

  it("reports turns and cost in the job summary", () => {
    expect(text).toContain("GITHUB_STEP_SUMMARY");
    expect(text).toContain("total_cost_usd");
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

describe("agent-refine readiness", () => {
  const { wf } = load("agent-refine");
  it("returns ready only from the agent's schema-validated answer", () => {
    const step = actionStep(wf);
    expect(step.with!.claude_args).toContain("--json-schema");
    const job = Object.values(wf.jobs)[0] as unknown as { outputs: Record<string, string> };
    expect(job.outputs.ready).toContain("steps.claude.outputs.structured_output");
    expect(job.outputs.ready).toContain("== true");
  });
});

describe("agent-implement", () => {
  const { wf } = load("agent-implement");

  it("reports back on the ticket when no pull request was opened", () => {
    const steps = Object.values(wf.jobs)[0].steps as (Step & { name?: string; if?: string })[];
    const report = steps.find((s) => s.name === "Report back when no pull request was opened");
    expect(report?.if).toContain("always()");
    expect(report?.run).toContain("permission_denials");
    expect(report?.run).toContain("gh issue comment");
  });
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

describe("agent-fix", () => {
  const { text, wf } = load("agent-fix");
  const args = actionStep(wf).with!.claude_args;

  it("waits for the required checks and hands the agent what failed", () => {
    const steps = Object.values(wf.jobs)[0].steps as (Step & { id?: string })[];
    const checks = steps.find((s) => s.id === "checks")!;
    expect(checks.run).toContain("gh pr checks");
    expect(checks.run).toContain("--required --watch");
    expect(actionStep(wf).with!.prompt).toContain("${{ steps.checks.outputs.summary }}");
  });

  it("merges the base branch in, and never resolves a conflict itself", () => {
    const steps = Object.values(wf.jobs)[0].steps as (Step & { id?: string })[];
    const sync = steps.find((s) => s.id === "sync")!;
    expect(sync.run).toContain("git merge --no-edit");
    expect(sync.run).toContain("git merge --abort");
    expect(actionStep(wf).with!.prompt).toContain("${{ steps.sync.outputs.status }}");
  });

  it("refuses any branch that is not an agent branch", () => {
    expect(text).toMatch(/case "\$BRANCH" in\s+agent\/\*\) ;;/);
  });

  it("cannot force-push, rebase or edit CI and agent config", () => {
    for (const rule of ["Bash(git push --force:*)", "Bash(git rebase:*)", "Bash(git reset --hard:*)", "Edit(.github/**)", "Edit(.claude/**)"]) {
      expect(args).toContain(rule);
    }
  });
});

describe.each(["agent-implement", "agent-fix"])("%s browsers", (name) => {
  const { wf } = load(name);
  const steps = Object.values(wf.jobs)[0].steps as (Step & { id?: string; name?: string; if?: string; env?: Record<string, string>; "continue-on-error"?: boolean })[];
  const install = steps.find((s) => s.id === "browsers")!;

  it("installs browsers only when asked, and a failed install never fails the run", () => {
    expect(install.if).toBe("inputs.browsers != ''");
    expect(install["continue-on-error"]).toBe(true);
  });

  it("passes the browser list through env and validates it before use", () => {
    expect(install.env!.BROWSERS).toBe("${{ inputs.browsers }}");
    expect(install.run).not.toContain("${{");
    expect(install.run).toMatch(/=~ \^\[a-z0-9/);
  });

  it("installs before the agent starts and tells it whether the browsers are there", () => {
    const at = (pred: (s: Step & { id?: string }) => boolean) => steps.findIndex(pred);
    expect(at((s) => s.id === "browsers")).toBeLessThan(at((s) => !!s.uses?.startsWith("anthropics/claude-code-action@")));
    expect(actionStep(wf).with!.prompt).toContain("${{ steps.browsers.outputs.status }}");
  });
});

describe("kit caller workflow", () => {
  const text = fs.readFileSync(path.join(ROOT, "kit", ".github", "workflows", "agents.yml"), "utf8");
  const wf = parse(text) as { on: Record<string, unknown>; jobs: Record<string, { if: string; uses: string }> };

  it("calls each reusable workflow and only on label or pull request events", () => {
    expect(Object.keys(wf.on).sort()).toEqual(["issue_comment", "issues", "pull_request"]);
    for (const name of ["refine", "implement", "review"]) {
      expect(wf.jobs[name].uses).toBe(`__HARNESS_REPO__/.github/workflows/agent-${name}.yml@__HARNESS_REF__`);
    }
    expect(wf.jobs.refine.if).toContain("'agent:refine'");
    expect(wf.jobs.implement.if).toContain("'agent:implement'");
    expect(wf.jobs.fix.if).toContain("'agent:fix'");
    expect(wf.jobs.fix.if).toContain("startsWith(github.event.pull_request.head.ref, 'agent/')");
    expect(wf.jobs.fix.if).toContain("github.event.pull_request.head.repo.full_name == github.repository");
  });

  it("only skips the human gate when autonomy allows it and the refiner said ready", () => {
    const job = wf.jobs["implement-after-refine"] as { if: string; uses: string; needs: string };
    expect(job.needs).toBe("refine");
    expect(job.uses).toBe("__HARNESS_REPO__/.github/workflows/agent-implement.yml@__HARNESS_REF__");
    expect(job.if).toContain("needs.refine.outputs.ready == 'true'");
    expect(job.if).toContain("!= 'gated'");
    // Auto-start on a new ticket only in full autonomy.
    expect(wf.jobs.refine.if).toMatch(/'opened'[\s\S]*== 'full'/);
  });

  it("re-refines on a reply only from a maintainer, never a bot, never in gated", () => {
    const cond = wf.jobs.refine.if;
    expect(cond).toContain("'agent:needs-answers'");
    expect(cond).toContain("github.event.comment.user.type != 'Bot'");
    expect(cond).toContain('["OWNER","MEMBER","COLLABORATOR"]');
    expect(cond).toMatch(/issue_comment[\s\S]*!= 'gated'/);
  });

  it("takes the implementer's turn cap from a repository variable, not a file edit", () => {
    for (const job of ["implement", "implement-after-refine", "fix"]) {
      const w = (wf.jobs[job] as unknown as { with: Record<string, unknown> }).with;
      expect(w.max_turns).toBe("${{ fromJSON(vars.HARNESS_IMPLEMENT_MAX_TURNS || '150') }}");
      expect(w.browsers).toBe("${{ vars.HARNESS_BROWSERS || '' }}");
    }
  });

  it("has no job that merges or approves", () => {
    expect(text).not.toMatch(/gh pr merge|gh pr review|auto_merge/);
  });

  it("passes only the two model credentials", () => {
    expect(text).not.toMatch(/secrets: inherit/);
  });
});
