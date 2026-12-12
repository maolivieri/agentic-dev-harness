# agentic-dev-harness

> **Work in progress.** The full README — workflow diagram, how to install it
> in your repo, results — lands with the first agent-made pull requests.

A public, verifiable agentic development workflow:

> ticket written like a business analyst would → agent reviews it and asks
> questions → human answers → agent plans and implements → PR with tests →
> CI + reviewer agent → a human reviews and merges.

## What is here today

- **`runner/`** — runs Claude Code agents headless, on demand, on a schedule
  or when files change, and records every run: output, status, duration, and
  tokens and cost in `usage.jsonl`. Guardrails: a global HALT switch, a
  per-job timeout that stops the whole process tree, a cheap shell precheck
  before waking a model, and no permission bypass.
- **CI** — lint, typecheck, tests, and an end-to-end run of an example job
  against a stub CLI (no model call, no API key).

## Run it

```bash
npm install
npm test
npm run example -w runner      # one job against the stub CLI → data/example/usage.jsonl
npm run hq                     # catalog of jobs and commands
```

With the Claude Code CLI installed and signed in:

```bash
HQ_WORKSPACE=runner/examples/workspace npm run hq -- run hello
```

Jobs live in `runner/hq.config.yaml` (gitignored); `runner/hq.config.example.yaml`
documents every field. Optional settings are in `runner/.env.example`.
