// @ts-check
import path from "node:path";
import { DEFAULT_REF, DEFAULT_REPO, init } from "./init.mjs";

const USAGE = `Usage: agentic-dev-harness init [dir] [--force] [--dry-run] [--ref <tag>] [--repo <owner/name>]

Installs the agentic-dev-harness kit into dir (default: current directory).
Existing files are kept: CLAUDE.md gets an import line, .claude/settings.json
gets the kit's rules merged in, anything else is skipped unless --force.

  --force        overwrite kit files that differ (project-owned seeds are never overwritten)
  --dry-run      show what would change, write nothing
  --ref <tag>    version of the reusable workflows to call (default: ${DEFAULT_REF})
  --repo <name>  repository that hosts the reusable workflows (default: ${DEFAULT_REPO})`;

/** @param {string[]} argv */
export function main(argv) {
  const [command, ...rest] = argv;
  if (command !== "init") {
    console.log(USAGE);
    return command === undefined || command === "--help" || command === "-h" ? 0 : 1;
  }
  /** @type {{ target: string, force: boolean, dryRun: boolean, ref?: string, repo?: string }} */
  const opts = { target: ".", force: false, dryRun: false };
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i];
    if (arg === "--force") opts.force = true;
    else if (arg === "--dry-run") opts.dryRun = true;
    else if (arg === "--ref" || arg === "--repo") {
      const value = rest[++i];
      if (!value) {
        console.error(`${arg} needs a value`);
        return 1;
      }
      opts[arg === "--ref" ? "ref" : "repo"] = value;
    } else if (arg.startsWith("-")) {
      console.error(`unknown option: ${arg}\n\n${USAGE}`);
      return 1;
    } else opts.target = arg;
  }

  const target = path.resolve(opts.target);
  const results = init({ ...opts, target });
  const width = Math.max(...results.map((r) => r.action.length));
  for (const r of results) {
    console.log(`${r.action.padEnd(width)}  ${r.file}${r.note ? `  (${r.note})` : ""}`);
  }
  console.log(opts.dryRun ? "\nDry run: nothing was written." : `\nKit installed in ${target}.`);
  console.log(`
Next steps:
  1. Fill CLAUDE.md (project, commands) and harness/domain/ (glossary, rules).
  2. Create the labels:
       gh label create agent:refine    --color 1d76db
       gh label create agent:implement --color 5319e7
       gh label create agent:review    --color 0e8a16
  3. Install the Claude GitHub app on the repository and add one secret:
     CLAUDE_CODE_OAUTH_TOKEN (from \`claude setup-token\`) or ANTHROPIC_API_KEY.
  4. Protect the default branch: required CI checks + one human approval.`);
  return 0;
}
