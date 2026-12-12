import fs from "node:fs";
import { parse } from "yaml";
import { z } from "zod";
import { getPaths } from "./paths.js";

const Channel = z.enum(["email", "telegram"]);

/**
 * Permission modes the runner may pass to `claude -p`. `bypassPermissions` is
 * deliberately absent: a headless agent never skips permission checks. To let
 * a job do more, widen the allow list in `.claude/settings.json`, where the
 * change is reviewed like any other code.
 */
export const PermissionMode = z.enum(["default", "acceptEdits", "plan"]);

const JobSchema = z
  .object({
    agent: z.string(),
    persona: z.string().optional(),
    command: z.string().regex(/^\/[\w-]+$/, "command must be a /slash-command").optional(),
    // Shell alternative to `command`: runs a script and uses its stdout as the
    // run output, WITHOUT invoking a model. For work that is already
    // deterministic (formatting a script's output, checking state) — spending
    // a model session on it is waste.
    run: z.string().optional(),
    // Cheap gate run BEFORE a scheduled job. Exit != 0 → the run is skipped
    // and the model is never invoked. Fails OPEN: an error or timeout in the
    // gate lets the job run, because a missed run costs more than an extra one.
    precheck: z.string().optional(),
    schedule: z.string().optional(),
    watch: z.string().optional(), // dir relative to the workspace; new file → run
    enabled: z.boolean().default(false),
    model: z.string().optional(),
    permissionMode: PermissionMode.optional(),
    timeoutMinutes: z.number().positive().optional(),
    notify: z.array(Channel).optional(),
    // "always" notifies every run; "alert" only when the agent marks the run
    // as worth an interruption (see ALERT_RE in notify/). Failures and
    // timeouts always notify, regardless of this.
    notifyWhen: z.enum(["always", "alert"]).default("always"),
    // Local "HH:MM": hold the notification until then. Lets a heavy job run
    // off-hours and deliver when someone will read it. Failures skip the queue.
    notifyAfter: z
      .string()
      .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'notifyAfter must be "HH:MM"')
      .optional(),
    description: z.string().optional(),
  })
  // No `schedule` and no `watch` = manual-only job (`npm run hq -- run <job>`).
  .refine((j) => Boolean(j.command) !== Boolean(j.run), {
    message: "job needs exactly one of `command` (model) or `run` (shell)",
  });

const DEFAULTS = {
  model: "claude-sonnet-5-5",
  permissionMode: "acceptEdits" as const,
  timeoutMinutes: 30,
  notify: [] as z.infer<typeof Channel>[],
};

export const ConfigSchema = z.object({
  defaults: z
    .object({
      model: z.string().default(DEFAULTS.model),
      permissionMode: PermissionMode.default(DEFAULTS.permissionMode),
      timeoutMinutes: z.number().positive().default(DEFAULTS.timeoutMinutes),
      notify: z.array(Channel).default(DEFAULTS.notify),
    })
    .default(DEFAULTS),
  jobs: z.record(z.string(), JobSchema),
  // Curated list, in priority order, shown at the top of the catalog.
  shortcuts: z.array(z.object({ cmd: z.string(), what: z.string() })).default([]),
});

export type HqConfig = z.infer<typeof ConfigSchema>;
export type JobConfig = z.infer<typeof JobSchema>;
export type Shortcut = HqConfig["shortcuts"][number];

export interface ResolvedJob extends JobConfig {
  id: string;
  model: string;
  permissionMode: z.infer<typeof PermissionMode>;
  timeoutMinutes: number;
  notify: z.infer<typeof Channel>[];
  notifyWhen: "always" | "alert";
}

export function parseConfig(yamlText: string): HqConfig {
  return ConfigSchema.parse(parse(yamlText));
}

export function loadConfig(file = getPaths().config): HqConfig {
  return parseConfig(fs.readFileSync(file, "utf8"));
}

export function resolveJobs(cfg: HqConfig): ResolvedJob[] {
  return Object.entries(cfg.jobs).map(([id, job]) => ({
    ...job,
    id,
    model: job.model ?? cfg.defaults.model,
    permissionMode: job.permissionMode ?? cfg.defaults.permissionMode,
    timeoutMinutes: job.timeoutMinutes ?? cfg.defaults.timeoutMinutes,
    notify: job.notify ?? cfg.defaults.notify,
  }));
}
