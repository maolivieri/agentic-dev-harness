import fs from "node:fs";
import { Hono } from "hono";
import { serve } from "@hono/node-server";
import { getPaths } from "./paths.js";
import { readState } from "./state.js";
import { runJob, isRunning } from "./executor.js";
import { notifyTest } from "./notify/index.js";
import type { Scheduler } from "./scheduler.js";

/** Local control API (state, run, enable/disable, halt). Binds to localhost only. */
export function createApp(scheduler: Scheduler) {
  const app = new Hono();

  app.get("/state", (c) =>
    c.json({
      state: readState(),
      jobs: scheduler.list().map((j) => ({ ...j, running: isRunning(j.id) })),
      halted: fs.existsSync(getPaths().haltPath),
    }),
  );

  app.post("/halt", (c) => {
    const { haltPath } = getPaths();
    if (fs.existsSync(haltPath)) {
      fs.unlinkSync(haltPath);
      return c.json({ halted: false });
    }
    fs.writeFileSync(haltPath, `halted via API at ${new Date().toISOString()}\n`);
    return c.json({ halted: true });
  });

  app.post("/jobs/:id/run", async (c) => {
    const job = scheduler.get(c.req.param("id"));
    if (!job) return c.json({ error: "unknown job" }, 404);
    if (isRunning(job.id)) return c.json({ error: "already running" }, 409);
    void runJob(job, "manual").catch(console.error); // fire and forget
    return c.json({ started: true });
  });

  app.post("/jobs/:id/toggle", async (c) => {
    const job = scheduler.get(c.req.param("id"));
    if (!job) return c.json({ error: "unknown job" }, 404);
    const file = getPaths().config;
    fs.writeFileSync(file, toggleEnabled(fs.readFileSync(file, "utf8"), job.id, !job.enabled));
    scheduler.reload();
    return c.json({ enabled: !job.enabled });
  });

  app.post("/notify-test", async (c) => c.json({ results: await notifyTest() }));
  return app;
}

export function startServer(scheduler: Scheduler) {
  const port = Number(process.env.HQ_API_PORT ?? 4100);
  serve({ fetch: createApp(scheduler).fetch, port, hostname: "127.0.0.1" });
  console.log(`[api] listening on http://127.0.0.1:${port}`);
}

/**
 * Flip `enabled:` inside a job's block, preserving all comments and
 * formatting (a parse → stringify round-trip would destroy them).
 */
export function toggleEnabled(yaml: string, jobId: string, enabled: boolean): string {
  const lines = yaml.split("\n");
  const start = lines.findIndex((l) => l.match(new RegExp(`^  ${jobId}:\\s*$`)));
  if (start === -1) throw new Error(`job block not found: ${jobId}`);
  for (let i = start + 1; i < lines.length; i++) {
    if (/^ {0,2}\S/.test(lines[i])) break; // next job block or top-level key
    if (/^\s+enabled:/.test(lines[i])) {
      lines[i] = lines[i].replace(/enabled:.*/, `enabled: ${enabled}`);
      return lines.join("\n");
    }
  }
  // Job block has no enabled key — insert one right after the block header.
  lines.splice(start + 1, 0, `    enabled: ${enabled}`);
  return lines.join("\n");
}
