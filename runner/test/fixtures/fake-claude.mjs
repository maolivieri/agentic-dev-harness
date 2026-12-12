#!/usr/bin/env node
// Stand-in for the Claude Code CLI in tests and CI: prints the same JSON
// envelope `claude -p --output-format json` prints, with fixed numbers, so the
// runner's full path runs without calling a model.
//   FAKE_CLAUDE_EXIT=<n>        exit with <n> before printing anything
//   FAKE_CLAUDE_ARGS_FILE=<f>   write the received argv to <f> (JSON)
import fs from "node:fs";

const args = process.argv.slice(2);
if (process.env.FAKE_CLAUDE_ARGS_FILE) {
  fs.writeFileSync(process.env.FAKE_CLAUDE_ARGS_FILE, JSON.stringify(args));
}
const exitCode = Number(process.env.FAKE_CLAUDE_EXIT ?? 0);
if (exitCode !== 0) {
  console.error("fake-claude: simulated failure");
  process.exit(exitCode);
}

const arg = (flag) => args[args.indexOf(flag) + 1];
const model = arg("--model") ?? "claude-sonnet-5-5";
console.log(
  JSON.stringify({
    type: "result",
    subtype: "success",
    is_error: false,
    num_turns: 3,
    result: `# Hello from the fake CLI\n\nRan ${arg("-p")} with ${model}.`,
    total_cost_usd: 0.0123,
    usage: { input_tokens: 10, output_tokens: 40 },
    modelUsage: {
      [model]: {
        inputTokens: 1200,
        outputTokens: 340,
        cacheReadInputTokens: 8000,
        cacheCreationInputTokens: 500,
        costUSD: 0.0123,
      },
    },
  }),
);
