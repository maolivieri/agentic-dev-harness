import fs from "node:fs";
import type { ResolvedJob } from "../config.js";
import type { RunRecord } from "../state.js";
import { emailConfigured, sendEmail } from "./email.js";
import { messengerFormat } from "./format.js";
import { allBots, botForPersona, sendTelegram, sendTelegramFull } from "./telegram.js";
import { enqueue, nextOccurrence, takeDue } from "./deferred.js";

const STATUS_ICON: Record<string, string> = {
  ok: "✅", failed: "❌", timeout: "⏰", running: "🔄",
};

/**
 * Marker the AGENT writes in its output when a run deserves to interrupt a
 * human (guardrail triggered, manual action needed). Jobs with
 * `notifyWhen: alert` only notify when it is present.
 *
 * It is an HTML comment so it never shows in the message — `stripAlert()`
 * removes it before formatting. Silence is the default for these jobs: most
 * runs end in "nothing to do", and notifying every one trains people to
 * ignore the channel.
 *
 * Tolerant to spacing and case (`<!--alert-->`, `<!-- ALERT -->`): an alert
 * lost to a missing space is worse than an extra message — fail towards
 * notifying.
 */
const ALERT_RE = /<!--\s*alert\s*-->/gi;

export function hasAlert(body: string): boolean {
  ALERT_RE.lastIndex = 0; // a global regex keeps state between calls
  return ALERT_RE.test(body);
}

export function stripAlert(body: string): string {
  return body.replace(ALERT_RE, "").trim();
}

/**
 * Notify the job's channels about a finished run, with the FULL content.
 * A failed or timed-out run always goes to email too, when email is set up.
 */
export async function notifyRun(job: ResolvedJob, run: RunRecord) {
  const channels = new Set<string>(job.notify);
  if (run.status !== "ok" && emailConfigured()) channels.add("email");
  if (channels.size === 0) return;

  const persona = job.persona ?? job.agent;
  const icon = STATUS_ICON[run.status] ?? "";
  const title = `${icon} ${persona} — ${job.id} (${run.status}, ${run.durationSec ?? "?"}s)`;
  const raw =
    run.outputFile && fs.existsSync(run.outputFile)
      ? fs.readFileSync(run.outputFile, "utf8")
      : (run.summary ?? "(no output)");

  // notifyWhen: "alert" — a successful run without the marker stays quiet.
  // Failures ignore this rule: a broken job is exactly what must be seen.
  if (job.notifyWhen === "alert" && run.status === "ok" && !hasAlert(raw)) {
    console.log(`[notify] ${job.id}: no alert marker — quiet`);
    return;
  }
  const body = stripAlert(raw);
  const full = `${icon} ${persona} · ${job.id}\n\n${messengerFormat(body)}`.trim();

  // `notifyAfter`: run off-hours, deliver later. Successful runs only —
  // failures jump the queue.
  if (job.notifyAfter && run.status === "ok") {
    enqueue({
      jobId: job.id,
      dueAt: nextOccurrence(job.notifyAfter).toISOString(),
      full, title, body,
      channels: [...channels],
      persona,
    });
    return;
  }

  await dispatch({ jobId: job.id, full, title, body, channels: [...channels], persona });
}

/** The actual send. Shared by the immediate and the deferred paths. */
async function dispatch(n: {
  jobId: string; full: string; title: string; body: string;
  channels: string[]; persona: string;
}) {
  const channels = new Set(n.channels);
  const tasks: Promise<void>[] = [];
  if (channels.has("telegram")) {
    tasks.push(
      sendTelegramFull(n.full, botForPersona(n.persona)).catch(async (err) => {
        console.error(`[notify] telegram failed (${n.jobId}), falling back to email:`, err);
        if (!channels.has("email") && emailConfigured()) {
          await sendEmail(`${n.title} (fallback: Telegram unavailable)`, n.body);
        }
      }),
    );
  }
  if (channels.has("email")) tasks.push(sendEmail(n.title, n.body));
  await Promise.all(tasks);
}

/**
 * Deliver whatever is due in the `notifyAfter` queue. Called every minute by
 * the scheduler. A send that fails here does not go back to the queue:
 * channels already fall back to email, and re-queueing would loop.
 */
export async function flushDeferred() {
  for (const item of takeDue()) {
    console.log(`[notify] delivering ${item.jobId} (held until ${item.dueAt})`);
    await dispatch(item).catch((err) =>
      console.error(`[notify] deferred delivery failed (${item.jobId}):`, err),
    );
  }
}

export async function notifyTest() {
  const msg = `Runner notification test (${new Date().toISOString()})`;
  const tests: [string, () => Promise<unknown>][] = [
    ["email", () => sendEmail("Runner — test", msg)],
    ...allBots().map((b): [string, () => Promise<unknown>] => [
      `telegram:${b.name}`,
      () => sendTelegram(msg, b),
    ]),
  ];
  const results: string[] = [];
  for (const [name, fn] of tests) {
    try {
      await fn();
      results.push(`${name}: ok`);
    } catch (err) {
      results.push(`${name}: ${(err as Error).message}`);
    }
  }
  return results;
}
