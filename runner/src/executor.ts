import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { getPaths, RUNNER_ROOT } from "./paths.js";
import type { ResolvedJob } from "./config.js";
import { recordRun, summarize, writeRunOutput, type RunRecord } from "./state.js";
import { appendUsage, parseClaudeResult } from "./usage.js";
import { notifyRun } from "./notify/index.js";

const running = new Set<string>();

export function isRunning(jobId: string) {
  return running.has(jobId);
}

/** The Claude Code CLI binary. CI points this at a stub that prints a fixed
 *  JSON envelope, so the full run path is tested without calling a model. */
const claudeBin = () => {
  const bin = process.env.HQ_CLAUDE_BIN ?? "claude";
  // A relative path is resolved here, not against the child's cwd.
  return bin.includes("/") ? path.resolve(bin) : bin;
};

/** Environment for child processes: scripts can find the workspace and the
 *  runner (e.g. `cd "$HQ_RUNNER_ROOT" && npx tsx src/healthcheck.ts`). */
const childEnv = (workspace: string, extra: Record<string, string> = {}) => ({
  ...process.env,
  HQ_WORKSPACE: workspace,
  HQ_RUNNER_ROOT: RUNNER_ROOT,
  ...extra,
});

/**
 * Run a job once: either a shell script (`run:`) or Claude Code headless
 * (`command:`) from the workspace root, where `.claude/` lives.
 * Retries once on failure.
 */
export async function runJob(
  job: ResolvedJob,
  trigger: RunRecord["trigger"],
): Promise<RunRecord> {
  if (running.has(job.id)) {
    throw new Error(`job ${job.id} is already running`);
  }
  // Global kill switch. Recorded so the history shows why nothing ran.
  if (fs.existsSync(getPaths().haltPath)) {
    const record: RunRecord = {
      job: job.id,
      startedAt: new Date().toISOString(),
      status: "halted",
      trigger,
      summary: "HALT file present — job not executed",
    };
    recordRun(record);
    console.log(`[run] ${job.id} skipped — HALT is on`);
    return record;
  }
  // Cheap gate (`precheck`): decide WITHOUT a model whether the run is worth
  // it. Scheduled runs only — a manual trigger is an explicit request and is
  // never swallowed by a script.
  if (job.precheck && trigger === "schedule" && !passesPrecheck(job)) {
    const record: RunRecord = {
      job: job.id,
      startedAt: new Date().toISOString(),
      status: "skipped",
      trigger,
      summary: "precheck found nothing to do — model not invoked",
    };
    recordRun(record);
    console.log(`[run] ${job.id} skipped by precheck`);
    return record; // no notification: skipping is the expected quiet path
  }
  running.add(job.id);
  try {
    let record = await runOnce(job, trigger);
    if (record.status === "failed") {
      record = await runOnce(job, trigger); // single retry
    }
    await notifyRun(job, record).catch((err) => console.error(`[notify] ${job.id}:`, err));
    return record;
  } finally {
    running.delete(job.id);
  }
}

/**
 * Contract: exit 0 = there is work, run; exit != 0 = nothing to do, skip.
 *
 * FAILS OPEN on purpose. If the script is missing, times out or crashes, this
 * returns `true` and the job runs. The gate exists to save model sessions, not
 * to become a silent single point of failure.
 */
function passesPrecheck(job: ResolvedJob): boolean {
  const { workspace } = getPaths();
  try {
    execFileSync("/bin/sh", ["-c", job.precheck!], {
      cwd: workspace,
      env: childEnv(workspace),
      stdio: ["ignore", "pipe", "pipe"],
      timeout: 60_000,
    });
    return true; // exit 0
  } catch (err) {
    const e = err as { status?: number; killed?: boolean };
    if (typeof e.status === "number" && e.status !== 0 && !e.killed) return false;
    console.error(`[precheck] ${job.id}: gate errored — letting the job run:`, err);
    return true; // error/timeout → fail open
  }
}

function runOnce(job: ResolvedJob, trigger: RunRecord["trigger"]): Promise<RunRecord> {
  const startedAt = new Date().toISOString();
  const base: RunRecord = { job: job.id, startedAt, status: "running", trigger };
  recordRun(base);
  const label = job.run ? `sh: ${job.run}` : (job.command ?? "");
  console.log(`[run] ${job.id} ${label} (${trigger})`);
  const { workspace } = getPaths();

  return new Promise((resolve) => {
    // `run` = plain shell, no model. `command` = Claude Code headless.
    const child = job.run
      ? spawn("/bin/sh", ["-c", job.run], {
          cwd: workspace,
          env: childEnv(workspace),
          stdio: ["ignore", "pipe", "pipe"],
          detached: true, // own process group — see killTree
        })
      : spawn(
          claudeBin(),
          [
            "-p", job.command!,
            "--permission-mode", job.permissionMode,
            "--model", job.model,
            // JSON envelope = text + the run's token usage. The text is
            // unwrapped in `finish` and flows to the record and notifications.
            "--output-format", "json",
          ],
          {
            cwd: workspace,
            // HQ_RUNNER=1 tells a command the runner will notify, so it
            // should not send its own notification.
            env: childEnv(workspace, { HQ_RUNNER: "1" }),
            stdio: ["ignore", "pipe", "pipe"], // claude -p waits on an open stdin otherwise
            detached: true, // own process group — see killTree
          },
        );

    // Kept separate: stdout must reach JSON.parse untouched. Mixing in stderr
    // (CLI warnings, network noise) would break the parse and lose the usage.
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => (stdout += d));
    child.stderr.on("data", (d) => (stderr += d));

    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      killTree(child.pid);
    }, job.timeoutMinutes * 60_000);

    let settled = false;
    const finish = (exitCode: number | null) => {
      if (settled) return; // `error` and `close` can both fire
      settled = true;
      clearTimeout(timer);
      // `run:` jobs are plain shell — there is no envelope to unwrap.
      const { text, usage } = job.run ? { text: "", usage: undefined } : parseClaudeResult(stdout);
      // Use the envelope text only when the envelope actually arrived. A run
      // that crashed before the result keeps stdout + stderr, where the
      // error message is.
      const output = usage ? text : stdout + stderr;
      const finishedAt = new Date().toISOString();
      const durationSec = Math.round((Date.parse(finishedAt) - Date.parse(startedAt)) / 1000);
      const record: RunRecord = {
        ...base,
        finishedAt,
        durationSec,
        status: timedOut ? "timeout" : exitCode === 0 ? "ok" : "failed",
        exitCode,
        outputFile: writeRunOutput(job.id, startedAt, output),
        summary: summarize(output),
        usage,
      };
      recordRun(record);
      if (usage) {
        appendUsage({
          ...usage,
          ts: startedAt,
          job: job.id,
          agent: job.agent,
          persona: job.persona ?? job.agent,
          trigger,
          status: record.status,
          durationSec,
        });
      }
      console.log(`[run] ${job.id} → ${record.status} (${record.durationSec}s)`);
      resolve(record);
    };

    child.on("error", (err) => {
      stderr += `\nspawn error: ${err.message}`;
      finish(-1);
    });
    child.on("close", finish);
  });
}

/**
 * Stop a run and everything it started. Killing only the direct child is not
 * enough: a shell's or the CLI's own subprocesses keep the stdout pipe open,
 * so the run would not end until they finished on their own — the timeout
 * would not hold. The child runs in its own process group (`detached`), so a
 * negative pid signals the whole group. SIGKILL follows if SIGTERM is ignored.
 */
function killTree(pid: number | undefined, graceMs = 5_000) {
  if (!pid) return;
  const signal = (sig: NodeJS.Signals) => {
    try {
      process.kill(-pid, sig);
    } catch {
      /* group already gone */
    }
  };
  signal("SIGTERM");
  setTimeout(() => signal("SIGKILL"), graceMs).unref();
}
