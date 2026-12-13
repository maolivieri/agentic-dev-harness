#!/usr/bin/env node
// @ts-check
import { main } from "./cli.mjs";

try {
  process.exitCode = await main(process.argv.slice(2));
} catch (err) {
  console.error(`error: ${err instanceof Error ? err.message : String(err)}`);
  process.exitCode = 1;
}
