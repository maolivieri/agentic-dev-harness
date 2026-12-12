/**
 * Mechanical audit of scheduled runs — no model.
 *
 * Replaces a model job that spent a session per day reading the run state to
 * conclude "all good" most of the time. Comparing timestamps with a cron
 * expression is deterministic work, and model sessions are the scarce
 * resource.
 *
 * Contract with the runner (a `run:` job with `notifyWhen: alert`):
 *   - stdout becomes the run record;
 *   - prints `<!--alert-->` only when something deserves an interruption —
 *     a normal day stays quiet;
 *   - exits 0 even when it finds problems: finding them is the job's RESULT,
 *     not its failure. Exit != 0 would mark the run `failed` and send a second,
 *     duplicate alert.
 */
import { pathToFileURL } from "node:url";
import { loadConfig, resolveJobs, type ResolvedJob } from "./config.js";
import { readState, type HqState } from "./state.js";

const HOUR = 3_600_000;
// Generous slack: covers delays, reboots and weekday-only jobs (Friday →
// Monday is 72 h with no expected run).
const STALE_DAILY = 36 * HOUR;
const STALE_WEEKDAY = 80 * HOUR;
const STALE_WEEKLY = 9 * 24 * HOUR;
const STALE_MONTHLY = 40 * 24 * HOUR;

/** Rough cron classification — it only has to pick the age limit. */
export function cadence(cron: string): { label: string; limit: number } {
  const [, , dom, month, dow] = cron.trim().split(/\s+/);
  if (month !== "*" || /^\d/.test(dom ?? "")) return { label: "monthly+", limit: STALE_MONTHLY };
  if (dow === "1-5") return { label: "weekdays", limit: STALE_WEEKDAY };
  if (dow && dow !== "*") return { label: "weekly", limit: STALE_WEEKLY };
  return { label: "daily", limit: STALE_DAILY };
}

function fmt(ms: number): string {
  const h = ms / HOUR;
  return h < 48 ? `${Math.round(h)}h` : `${Math.round(h / 24)}d`;
}

export function healthReport(jobs: ResolvedJob[], state: HqState, now = Date.now()): string {
  const problems: string[] = [];
  let ok = 0;
  let skipped = 0;

  for (const job of [...jobs].sort((a, b) => a.id.localeCompare(b.id))) {
    if (!job.enabled || !job.schedule) continue; // watch-only jobs have no cadence
    const last = state.jobs[job.id]?.lastRun;
    const { label, limit } = cadence(job.schedule);

    if (!last) {
      problems.push(`• \`${job.id}\` — never ran (${label})`);
      continue;
    }
    const age = now - Date.parse(last.startedAt);
    if (Number.isNaN(age)) {
      problems.push(`• \`${job.id}\` — unreadable timestamp: ${last.startedAt}`);
    } else if (last.status === "failed" || last.status === "timeout") {
      problems.push(`• \`${job.id}\` — last run **${last.status}** (${fmt(age)} ago)`);
    } else if (age > limit) {
      problems.push(`• \`${job.id}\` — ${label}, stale for **${fmt(age)}** (limit ${fmt(limit)})`);
    } else if (last.status === "skipped") {
      skipped++;
    } else {
      ok++;
    }
  }

  const total = ok + skipped + problems.length;
  const head = `🏥 runner — ${total} scheduled jobs · ${ok} ok · ${skipped} skipped by precheck`;
  if (problems.length === 0) return `${head} · no problems`;
  return ["<!--alert-->", `${head} · **${problems.length} with problems**`, "", ...problems].join("\n");
}

function main() {
  try {
    console.log(healthReport(resolveJobs(loadConfig()), readState()));
  } catch (err) {
    console.log(`<!--alert-->\n🏥 healthcheck DID NOT RUN: ${(err as Error).message}`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
