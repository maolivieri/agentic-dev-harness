import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseConfig, resolveJobs } from "../src/config.js";
import { RUNNER_ROOT } from "../src/paths.js";

describe("config", () => {
  it("parses the committed example config", () => {
    const text = fs.readFileSync(path.join(RUNNER_ROOT, "hq.config.example.yaml"), "utf8");
    const jobs = resolveJobs(parseConfig(text));
    expect(jobs.map((j) => j.id)).toContain("hello");
    // Nothing in the example runs on its own.
    expect(jobs.filter((j) => j.enabled)).toEqual([]);
  });

  it("applies defaults, with acceptEdits as the default permission mode", () => {
    const [job] = resolveJobs(parseConfig("jobs:\n  a:\n    agent: x\n    command: /a\n"));
    expect(job).toMatchObject({
      id: "a",
      enabled: false,
      permissionMode: "acceptEdits",
      notify: [],
      notifyWhen: "always",
    });
  });

  it("lets a job override defaults", () => {
    const [job] = resolveJobs(
      parseConfig(
        "defaults:\n  model: m1\njobs:\n  a:\n    agent: x\n    command: /a\n    model: m2\n    permissionMode: plan\n",
      ),
    );
    expect(job).toMatchObject({ model: "m2", permissionMode: "plan" });
  });

  it.each([
    ["neither command nor run", "jobs:\n  a:\n    agent: x\n"],
    ["both command and run", "jobs:\n  a:\n    agent: x\n    command: /a\n    run: echo\n"],
    ["a command without a slash", "jobs:\n  a:\n    agent: x\n    command: a\n"],
    ["bypassPermissions", "jobs:\n  a:\n    agent: x\n    command: /a\n    permissionMode: bypassPermissions\n"],
    ["a malformed notifyAfter", 'jobs:\n  a:\n    agent: x\n    run: echo\n    notifyAfter: "8:30"\n'],
  ])("rejects %s", (_label, yaml) => {
    expect(() => parseConfig(yaml)).toThrow();
  });
});
