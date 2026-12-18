// @ts-check
// Copies the kit into a target repository without clobbering what is there.
// Plain JavaScript with no dependencies, so `npx` can run it straight from git.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const KIT_DIR = fileURLToPath(new URL("../../kit/", import.meta.url));
export const DEFAULT_REPO = "maolivieri/agentic-dev-harness";
export const DEFAULT_REF = "v1";
/** How much a human gates before the pull request. Merging is always human. */
export const AUTONOMY_LEVELS = /** @type {const} */ (["gated", "auto", "full"]);
export const DEFAULT_AUTONOMY = "gated";

const CLAUDE_IMPORT = "@harness/HARNESS.md";
const SETTINGS = path.join(".claude", "settings.json");
const CALLER_WORKFLOW = path.join(".github", "workflows", "agents.yml");

/** Files the project owns after the first install: never overwritten, not even with --force. */
export const SEED_FILES = new Set([
  path.join("harness", "memory", "progress.md"),
  path.join("harness", "domain", "glossary.md"),
  path.join("harness", "domain", "rules.md"),
]);

/**
 * @typedef {"created" | "overwritten" | "patched" | "merged" | "unchanged" | "skipped"} Action
 * @typedef {{ file: string, action: Action, note?: string }} Result
 * @typedef {{
 *   target: string,
 *   force?: boolean,
 *   dryRun?: boolean,
 *   repo?: string,
 *   ref?: string,
 *   autonomy?: string,
 *   kitDir?: string,
 * }} InitOptions
 */

/**
 * @param {string} dir
 * @param {string} [base]
 * @returns {string[]} relative paths of every file under dir, sorted
 */
export function listFiles(dir, base = dir) {
  /** @type {string[]} */
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listFiles(full, base));
    else if (entry.isFile()) out.push(path.relative(base, full));
  }
  return out.sort();
}

/**
 * @param {string} text
 * @param {{ repo: string, ref: string, autonomy: string }} vars
 */
export function render(text, { repo, ref, autonomy }) {
  return text
    .replaceAll("__HARNESS_REPO__", repo)
    .replaceAll("__HARNESS_REF__", ref)
    .replaceAll("__AUTONOMY__", autonomy);
}

/**
 * Appends the harness import to an existing CLAUDE.md, once.
 * @param {string} existing
 * @returns {string | null} the new content, or null when already imported
 */
export function patchClaudeMd(existing) {
  if (existing.split("\n").some((line) => line.trim() === CLAUDE_IMPORT)) return null;
  const sep = existing.endsWith("\n") ? "\n" : "\n\n";
  return `${existing}${sep}## Agentic harness\n\n${CLAUDE_IMPORT}\n`;
}

/**
 * Rules an older kit wrote that this one takes back. Only these exact strings
 * are removed; a project's own rules are never touched.
 * `Read(./.env.*)` also hid `.env.example`, which agents need to read.
 */
export const RETIRED_RULES = { allow: [], deny: ["Read(./.env.*)"] };

/**
 * Union of permission rules: keeps every existing rule, adds the kit's, and
 * drops only the rules in RETIRED_RULES.
 * @param {string} existingText
 * @param {string} kitText
 * @returns {string | null} the merged JSON, or null when nothing changes
 */
export function mergeSettings(existingText, kitText) {
  /** @type {any} */
  let existing;
  try {
    existing = JSON.parse(existingText);
  } catch {
    throw new Error(`${SETTINGS} is not valid JSON; fix it or merge the kit's rules by hand`);
  }
  const kit = JSON.parse(kitText);
  let changed = false;
  existing.permissions ??= {};
  for (const key of /** @type {const} */ (["allow", "deny"])) {
    /** @type {string[]} */
    const rules = (existing.permissions[key] ?? []).filter((/** @type {string} */ rule) => {
      const retired = /** @type {string[]} */ (RETIRED_RULES[key]).includes(rule);
      if (retired) changed = true;
      return !retired;
    });
    for (const rule of kit.permissions?.[key] ?? []) {
      if (!rules.includes(rule)) {
        rules.push(rule);
        changed = true;
      }
    }
    if (rules.length) existing.permissions[key] = rules;
  }
  return changed ? `${JSON.stringify(existing, null, 2)}\n` : null;
}

/**
 * @param {InitOptions} options
 * @returns {Result[]}
 */
export function init(options) {
  const {
    target,
    force = false,
    dryRun = false,
    repo = DEFAULT_REPO,
    ref = DEFAULT_REF,
    autonomy = DEFAULT_AUTONOMY,
    kitDir = KIT_DIR,
  } = options;
  if (!(/** @type {readonly string[]} */ (AUTONOMY_LEVELS)).includes(autonomy)) {
    throw new Error(`autonomy must be one of ${AUTONOMY_LEVELS.join(", ")}; got "${autonomy}"`);
  }
  if (!fs.existsSync(target) || !fs.statSync(target).isDirectory()) {
    throw new Error(`target is not a directory: ${target}`);
  }

  /** @type {Result[]} */
  const results = [];
  /** @param {string} rel @param {string} content */
  const write = (rel, content) => {
    if (dryRun) return;
    const dest = path.join(target, rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, content);
  };

  for (const rel of listFiles(kitDir)) {
    let content = fs.readFileSync(path.join(kitDir, rel), "utf8");
    if (rel === CALLER_WORKFLOW) content = render(content, { repo, ref, autonomy });
    const dest = path.join(target, rel);

    if (!fs.existsSync(dest)) {
      write(rel, content);
      results.push({ file: rel, action: "created" });
      continue;
    }

    const current = fs.readFileSync(dest, "utf8");
    if (current === content) {
      results.push({ file: rel, action: "unchanged" });
    } else if (rel === "CLAUDE.md") {
      const patched = patchClaudeMd(current);
      if (patched === null) results.push({ file: rel, action: "unchanged" });
      else {
        write(rel, patched);
        results.push({ file: rel, action: "patched", note: `imports ${CLAUDE_IMPORT}` });
      }
    } else if (rel === SETTINGS) {
      const merged = mergeSettings(current, content);
      if (merged === null) results.push({ file: rel, action: "unchanged" });
      else {
        write(rel, merged);
        results.push({ file: rel, action: "merged", note: "kit permission rules merged" });
      }
    } else if (SEED_FILES.has(rel)) {
      results.push({ file: rel, action: "skipped", note: "owned by the project" });
    } else if (force) {
      write(rel, content);
      results.push({ file: rel, action: "overwritten" });
    } else {
      results.push({ file: rel, action: "skipped", note: "exists; --force to overwrite" });
    }
  }
  return results;
}
