import fs from "node:fs";
import { loadConfig, resolveJobs } from "./config.js";
import { runJob } from "./executor.js";
import { readState } from "./state.js";
import { notifyTest } from "./notify/index.js";
import { botForPersona, sendTelegramFull } from "./notify/telegram.js";
import { messengerFormat } from "./notify/format.js";
import { ensureDirs } from "./paths.js";
import { loadEnv } from "./env.js";
import { printCatalog, catalogMarkdown, commandsMdPath } from "./catalog.js";

const USAGE =
  "usage: npm run hq -- <help|list|run <job> [<job>...]|commands [--write]|notify <persona> [file]|notify-test>";

async function main() {
  loadEnv();
  ensureDirs();
  const [cmd, ...args] = process.argv.slice(2);
  const config = loadConfig();
  const jobs = resolveJobs(config);

  switch (cmd) {
    case "list": {
      const state = readState();
      console.log("JOB                    ENABLED  WHEN                 LAST RUN");
      for (const j of jobs) {
        const last = state.jobs[j.id]?.lastRun;
        const lastStr = last ? `${last.status} @ ${last.startedAt}` : "—";
        const when = j.schedule ?? (j.watch ? `watch:${j.watch}` : "manual");
        console.log(`${j.id.padEnd(22)} ${String(j.enabled).padEnd(8)} ${when.padEnd(20)} ${lastStr}`);
      }
      break;
    }
    case "run": {
      // Several jobs = a sequence; it stops at the first one that does not
      // end "ok" (no point running a report on top of a broken sync).
      if (args.length === 0) {
        console.error(`usage: npm run hq -- run <job> [<job>...]. Jobs: ${jobs.map((j) => j.id).join(", ")}`);
        process.exit(1);
      }
      const unknown = args.filter((id) => !jobs.some((j) => j.id === id));
      if (unknown.length) {
        console.error(`unknown job: ${unknown.join(", ")}. Try: ${jobs.map((j) => j.id).join(", ")}`);
        process.exit(1);
      }
      for (const id of args) {
        const record = await runJob(jobs.find((j) => j.id === id)!, "manual");
        console.log(JSON.stringify(record, null, 2));
        if (record.status !== "ok") {
          console.error(`[run] ${id} ended "${record.status}" — stopping the sequence`);
          process.exit(1);
        }
      }
      process.exit(0);
      break; // unreachable; keeps no-fallthrough happy
    }
    case "notify": {
      // notify <persona> [file] — sends the file (or stdin) through the
      // persona's Telegram bot. For commands run in an interactive session;
      // headless runs are notified by the runner itself (HQ_RUNNER=1).
      const [persona, file] = args;
      if (!persona) {
        console.error("usage: npm run hq -- notify <persona> [file]   (no file: reads stdin)");
        process.exit(1);
      }
      const text = (file ? fs.readFileSync(file, "utf8") : fs.readFileSync(0, "utf8")).trim();
      if (!text) {
        console.error("[notify] empty text — nothing sent");
        process.exit(1);
      }
      const bot = botForPersona(persona);
      if (!bot) {
        console.error("[notify] Telegram is not configured (TELEGRAM_* in runner/.env)");
        process.exit(1);
      }
      await sendTelegramFull(messengerFormat(text), bot);
      console.log(`[notify] sent through bot ${bot.name}`);
      break;
    }
    case "notify-test":
      console.log((await notifyTest()).join("\n"));
      break;
    case "commands":
      if (args.includes("--write")) {
        fs.writeFileSync(commandsMdPath(), catalogMarkdown(jobs, config.shortcuts));
        console.log(`written: ${commandsMdPath()}`);
      } else {
        printCatalog(jobs, config.shortcuts);
      }
      break;
    default:
      console.log(`${USAGE}\n`);
      printCatalog(jobs, config.shortcuts);
  }
}

void main();
