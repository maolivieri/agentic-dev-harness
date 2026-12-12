import fs from "node:fs";
import path from "node:path";
import cron, { type ScheduledTask } from "node-cron";
import { loadConfig, resolveJobs, type ResolvedJob } from "./config.js";
import { runJob } from "./executor.js";
import { flushDeferred } from "./notify/index.js";
import { getPaths } from "./paths.js";

/** Cron timezone: HQ_TIMEZONE, else the machine's local zone (the same clock
 *  `notifyAfter` uses). */
const timezone = () =>
  process.env.HQ_TIMEZONE ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
// New files tend to arrive in bursts — wait for the burst to settle before
// firing a watch job.
const WATCH_DEBOUNCE_MS = 60_000;

export class Scheduler {
  private tasks: ScheduledTask[] = [];
  private watchers: fs.FSWatcher[] = [];
  private debounces = new Map<string, NodeJS.Timeout>();
  private jobs: ResolvedJob[] = [];

  start() {
    this.reload();
    // Tick of the `notifyAfter` queue: deliver what is due. Kept outside
    // reload() because it does not depend on the config — it survives an
    // invalid config, otherwise a broken YAML would hold messages forever.
    cron.schedule("* * * * *", () => void flushDeferred().catch(console.error), {
      timezone: timezone(),
    });
    // Hot-reload when the config changes. Watch the parent DIRECTORY, not
    // the file: a `git pull` replaces the file via write + rename, which
    // swaps the inode a file-level fs.watch is attached to — the watcher
    // keeps running but never fires again. In production that meant jobs
    // disabled in the config kept running on schedule for a week, until the
    // run history gave it away. A directory's inode does not change when a
    // file inside it is replaced, so this survives it. Editor saves fire
    // several events — debounce them.
    const config = getPaths().config;
    let timer: NodeJS.Timeout | undefined;
    fs.watch(path.dirname(config), (_event, filename) => {
      if (filename !== path.basename(config)) return;
      clearTimeout(timer);
      timer = setTimeout(() => this.reload(), 500);
    });
    // Belt and braces: whatever breaks the watch next time, cap how long a
    // config edit can be silently ignored. Cheap — re-reads one YAML file.
    setInterval(() => this.reload(), 60 * 60_000).unref();
  }

  reload() {
    try {
      this.jobs = resolveJobs(loadConfig());
    } catch (err) {
      console.error("[config] invalid config — keeping previous schedule:", (err as Error).message);
      return;
    }
    for (const t of this.tasks) t.stop();
    for (const w of this.watchers) w.close();
    for (const d of this.debounces.values()) clearTimeout(d);
    this.tasks = [];
    this.watchers = [];
    this.debounces.clear();

    const { workspace } = getPaths();
    let scheduled = 0;
    let watched = 0;
    for (const job of this.jobs) {
      if (!job.enabled) continue;
      if (job.schedule) {
        if (!cron.validate(job.schedule)) {
          console.error(`[config] ${job.id}: invalid cron "${job.schedule}" — skipped`);
        } else {
          this.tasks.push(
            cron.schedule(job.schedule, () => void runJob(job, "schedule").catch(console.error), {
              timezone: timezone(),
            }),
          );
          scheduled++;
        }
      }
      if (job.watch) {
        const dir = path.resolve(workspace, job.watch);
        if (!fs.existsSync(dir)) {
          console.error(`[config] ${job.id}: watch dir not found: ${dir} — skipped`);
          continue;
        }
        this.watchers.push(
          fs.watch(dir, (_event, filename) => {
            if (!filename || filename.startsWith(".")) return; // .DS_Store etc.
            console.log(`[watch] ${job.id}: ${filename} changed — debouncing`);
            clearTimeout(this.debounces.get(job.id));
            this.debounces.set(
              job.id,
              setTimeout(() => void runJob(job, "watch").catch(console.error), WATCH_DEBOUNCE_MS),
            );
          }),
        );
        watched++;
      }
    }
    console.log(`[config] loaded ${this.jobs.length} jobs — ${scheduled} scheduled, ${watched} watching`);
  }

  list(): ResolvedJob[] {
    return this.jobs;
  }

  get(id: string): ResolvedJob | undefined {
    return this.jobs.find((j) => j.id === id);
  }
}
