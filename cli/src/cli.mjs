// @ts-check
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline/promises";
import { AUTONOMY_LEVELS, DEFAULT_AUTONOMY, DEFAULT_REF, DEFAULT_REPO, init } from "./init.mjs";

const USAGE = `Usage: agentic-dev-harness init [dir] [--autonomy <level>] [--force] [--dry-run] [--ref <tag>] [--repo <owner/name>]

Installs the agentic-dev-harness kit into dir (default: current directory).
Existing files are kept: CLAUDE.md gets an import line, .claude/settings.json
gets the kit's rules merged in, anything else is skipped unless --force.

  --autonomy     how much a human gates before the pull request (asked when omitted in a terminal):
                   gated  human applies agent:refine, then agent:implement (default)
                   auto   human applies agent:refine; a ticket with no questions is built right away
                   full   opening a ticket starts refinement; a ticket with no questions is built right away
                 A human always answers questions, reviews and merges.
  --force        overwrite kit files that differ (project-owned seeds are never overwritten)
  --dry-run      show what would change, write nothing
  --ref <tag>    version of the reusable workflows to call (default: ${DEFAULT_REF})
  --repo <name>  repository that hosts the reusable workflows (default: ${DEFAULT_REPO})`;

export const AUTONOMY_QUESTION = `How autonomous should the agents be? A human always reviews and merges.
  1) gated  you start refinement, then you start implementation   (default)
  2) auto   you start refinement; tickets without questions are built right away
  3) full   opening a ticket starts everything; you answer questions and merge
Choose [1-3]: `;

/**
 * @param {string} answer
 * @returns {string | undefined}
 */
export function parseAutonomyAnswer(answer) {
  const a = answer.trim().toLowerCase();
  if (a === "") return DEFAULT_AUTONOMY;
  const byNumber = AUTONOMY_LEVELS[Number(a) - 1];
  if (/^[1-3]$/.test(a) && byNumber) return byNumber;
  return (/** @type {readonly string[]} */ (AUTONOMY_LEVELS)).includes(a) ? a : undefined;
}

async function askAutonomy() {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    for (;;) {
      const level = parseAutonomyAnswer(await rl.question(AUTONOMY_QUESTION));
      if (level) return level;
    }
  } finally {
    rl.close();
  }
}

/**
 * True when the project's package.json lists Playwright, so the agents should get a browser.
 * @param {string} target
 */
export function usesPlaywright(target) {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(target, "package.json"), "utf8"));
    const deps = { ...pkg.dependencies, ...pkg.devDependencies };
    return "@playwright/test" in deps || "playwright" in deps;
  } catch {
    return false;
  }
}

/**
 * @param {string[]} argv
 * @param {{ interactive?: boolean }} [env]
 */
export async function main(argv, env = { interactive: Boolean(process.stdin.isTTY) }) {
  const [command, ...rest] = argv;
  if (command !== "init") {
    console.log(USAGE);
    return command === undefined || command === "--help" || command === "-h" ? 0 : 1;
  }
  /** @type {{ target: string, force: boolean, dryRun: boolean, ref?: string, repo?: string, autonomy?: string }} */
  const opts = { target: ".", force: false, dryRun: false };
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i];
    if (arg === "--force") opts.force = true;
    else if (arg === "--dry-run") opts.dryRun = true;
    else if (arg === "--ref" || arg === "--repo" || arg === "--autonomy") {
      const value = rest[++i];
      if (!value) {
        console.error(`${arg} needs a value`);
        return 1;
      }
      opts[/** @type {"ref" | "repo" | "autonomy"} */ (arg.slice(2))] = value;
    } else if (arg.startsWith("-")) {
      console.error(`unknown option: ${arg}\n\n${USAGE}`);
      return 1;
    } else opts.target = arg;
  }

  if (!opts.autonomy && env.interactive) opts.autonomy = await askAutonomy();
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
       gh label create agent:fix       --color d93f0b
       gh label create ticket          --color c5def5   # the ticket template applies it
  3. Install the Claude GitHub app on the repository and add one secret:
     CLAUDE_CODE_OAUTH_TOKEN (from \`claude setup-token\`) or ANTHROPIC_API_KEY.
  4. Protect the default branch: required CI checks + one human approval.
  Autonomy: ${opts.autonomy ?? DEFAULT_AUTONOMY}. Change it later without reinstalling:
       gh variable set HARNESS_AUTONOMY --body auto`);
  if (usesPlaywright(target)) {
    console.log(`  Playwright found: let the agents run the end-to-end tests before they push:
       gh variable set HARNESS_BROWSERS --body chromium`);
  }
  return 0;
}
