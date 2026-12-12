import fs from "node:fs";
import { getPaths, ensureDirs } from "../paths.js";

/**
 * Queue of notifications held by `notifyAfter`.
 *
 * Lets a heavy job run off-hours, when model capacity is free, and deliver
 * its message when someone will read it.
 *
 * Persisted on disk because the daemon restarts (deploys, reboots) and an
 * in-memory queue would lose exactly the messages from the runs that matter.
 * Atomic write via a temp file + rename.
 */
export interface PendingNotification {
  jobId: string;
  /** ISO — when it may be delivered. */
  dueAt: string;
  /** Messenger body, already formatted. */
  full: string;
  /** Email subject. */
  title: string;
  /** Raw body (no headline) for email. */
  body: string;
  channels: string[];
  persona: string;
}

function read(): PendingNotification[] {
  try {
    const parsed = JSON.parse(fs.readFileSync(getPaths().pendingNotifyPath, "utf8"));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return []; // missing or corrupt file — empty queue, never crashes the runner
  }
}

function write(items: PendingNotification[]) {
  ensureDirs();
  const { pendingNotifyPath } = getPaths();
  const tmp = pendingNotifyPath + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(items, null, 2));
  fs.renameSync(tmp, pendingNotifyPath);
}

/**
 * Next local "HH:MM" from `from`. If it already passed today, it is tomorrow:
 * a 03:00 job with notifyAfter 08:30 delivers today at 08:30; a 09:00 job with
 * the same notifyAfter delivers tomorrow (so notifyAfter should always be
 * LATER than the cron time).
 */
export function nextOccurrence(hhmm: string, from = new Date()): Date {
  const [h, m] = hhmm.split(":").map(Number);
  const due = new Date(from);
  due.setHours(h, m, 0, 0);
  if (due <= from) due.setDate(due.getDate() + 1);
  return due;
}

export function enqueue(item: PendingNotification) {
  const items = read();
  // One pending item per job: if the job ran again before delivery, only the
  // latest result matters.
  write([...items.filter((i) => i.jobId !== item.jobId), item]);
  console.log(`[notify] ${item.jobId}: held until ${item.dueAt}`);
}

/** Remove and return everything that is due. */
export function takeDue(now = new Date()): PendingNotification[] {
  const items = read();
  if (items.length === 0) return [];
  const due = items.filter((i) => Date.parse(i.dueAt) <= now.getTime());
  if (due.length > 0) write(items.filter((i) => !due.includes(i)));
  return due;
}
