# agentic-dev-harness

> **Work in progress.** The full README — workflow diagram, cost per ticket,
> how to install the workflow in your own repo — lands with the first
> agent-made pull requests.

A public, verifiable agentic development workflow, and the product it builds.

> ticket written like a business analyst would → agent reviews it and asks
> questions → human answers → agent plans and implements → PR with tests →
> CI + reviewer agent → a human reviews and merges.

## The product: volunteer scheduling for church ministries

`app/` — leaders set up ministries and roles, register volunteers and the days
they cannot serve, create services and assign people. The app blocks invalid
assignments, warns about conflicts (unavailable, already serving in another
role) and ranks candidates so the load is spread across the month.

Version 1 is deliberately small. Everything else — login, reminders,
repertoire and chords, process sheets, files, mobile, sound-desk integration —
is built from tickets, by agents, through this workflow.

## The factory

- **`CLAUDE.md`** — the contract every agent reads: layout, commands,
  conventions, what it may do, must ask about, and must never do.
- **`.claude/settings.json`** — the same limits, enforced as permissions.
- **`docs/architecture.md`** — how the app is built and why.
- **`runner/`** — runs Claude Code agents headless and records every run's
  output, status, tokens and cost (`usage.jsonl`). Guardrails: HALT switch,
  per-job timeout that stops the whole process tree, a shell precheck before
  waking a model, no permission bypass.
- **CI** — lint, typecheck, unit tests, production build, browser test, and an
  end-to-end runner job against a stub CLI (no model call, no API key).

## Run it

```bash
npm install
npm test                                   # unit tests, every workspace
DATABASE_PATH=data/demo.db npm run db:seed -w app   # fictitious demo data
DATABASE_PATH=data/demo.db npm run dev -w app       # http://localhost:3000
```

Runner:

```bash
npm run example -w runner      # one job against the stub CLI → data/example/usage.jsonl
npm run hq                     # catalog of jobs and commands
```
