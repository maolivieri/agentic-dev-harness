import { ensureDirs } from "./paths.js";
import { Scheduler } from "./scheduler.js";
import { startServer } from "./server.js";
import { loadEnv } from "./env.js";

loadEnv();
ensureDirs();

const scheduler = new Scheduler();
scheduler.start();
startServer(scheduler);

console.log("[runner] daemon up");
