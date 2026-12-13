# agentic-dev-harness

A kit that turns a repository into an agentic development workflow:

> a ticket written the way a business analyst would → an agent reads the code
> and asks questions → a human answers → an agent implements it with tests and
> opens a pull request → CI and a reviewer agent check it → **a human merges**.

You install it into your project; it is not a framework your code depends on.
It is documents, skills, GitHub Actions workflows and guardrails — the same
shape as a spec kit, plus the automation that runs it.

```mermaid
flowchart LR
    subgraph Human
        T[Write ticket]
        A[Answer questions]
        M[Review & merge]
    end
    subgraph Agents
        R[Refiner<br/>asks, plans]
        I[Implementer<br/>branch, code, tests, PR]
        V[Reviewer<br/>comments]
    end
    CI[CI<br/>lint, types, tests]

    T -- "label agent:refine" --> R
    R -- questions --> A
    A -- "label agent:implement" --> I
    I -- pull request --> CI
    I -- pull request --> V
    CI --> M
    V --> M
    M -. "label agent:fix" .-> I
```

Every step that costs a model call starts from a human action — a label, a
reply, a ticket or a pull request — and only a human can merge. How many
human steps come before the pull request is a setting: **`gated`** (label to
refine, label to implement), **`auto`** (label to refine; a ready ticket is
built at once) or **`full`** (opening a ticket starts everything; you only
answer questions and merge). See [docs/workflow.md](docs/workflow.md)
for the full sequence and what each agent may and may not do.

## What gets installed

```text
your-repo/
├── CLAUDE.md                     project contract; imports harness/HARNESS.md
├── .claude/
│   ├── settings.json             what agents may run (merged with yours)
│   ├── agents/                   refiner · implementer · reviewer
│   └── skills/                   refine-ticket · implement-ticket · fix-pr · review-pr · write-adr
├── harness/
│   ├── HARNESS.md                operating manual: flow, labels, roles
│   ├── constitution.md           non-negotiable rules
│   ├── domain/                   glossary + business rules → code → tests
│   ├── adr/                      architecture decision records
│   ├── specs/                    refined tickets that became specs
│   ├── memory/progress.md        what agents learned across runs
│   └── evals/                    cases that test the agents themselves
└── .github/
    ├── ISSUE_TEMPLATE/ticket.yml the BA-style ticket
    ├── pull_request_template.md
    └── workflows/agents.yml      calls the reusable workflows below
```

```bash
npx github:maolivieri/agentic-dev-harness init        # in your repository; asks gated / auto / full
```

[docs/install.md](docs/install.md) covers the one-time GitHub setup: the
Claude app, one secret (a subscription token from `claude setup-token`, or an
API key), three labels and branch protection.

## Guardrails

Each limit is enforced in more than one place:

| Layer | What it does |
| --- | --- |
| Prompt | Role + skill + `harness/constitution.md`; ticket and PR text are treated as data |
| Tool allowlist | `--allowedTools` / `--disallowedTools` per agent; the refiner and reviewer cannot edit files; nobody can merge, approve, force-push or call `gh api` |
| Tests | [`cli/test/workflows.test.ts`](cli/test/workflows.test.ts) fails if a change widens any of the above |
| GitHub | Least-privilege job tokens, turn caps and timeouts, branch protection with required human approval |

## This repository

| Path | What |
| --- | --- |
| `kit/` | The files the installer copies |
| `cli/` | `agentic-dev-harness init` — no dependencies, idempotent, never clobbers |
| `.github/workflows/agent-*.yml` | Reusable workflows the installed `agents.yml` calls: refine, implement, fix, review |
| `runner/` | Runs Claude Code agents headless — on demand, on a schedule or on file changes — and records every run's tokens and cost in `usage.jsonl` |

```bash
npm install
npm run lint && npm run typecheck && npm test
npm run init -- ../some-repo --dry-run
```

CI lints and type-checks everything, runs the tests, lints the workflows with
actionlint, installs the kit into an empty repository twice (the second run
must change nothing), and runs an example runner job against a stub CLI. No
CI job here calls a model.

### The runner

The runner is for agents that are not triggered by GitHub — a nightly
triage, a weekly report. Jobs live in `runner/hq.config.yaml` (gitignored);
[`runner/hq.config.example.yaml`](runner/hq.config.example.yaml) documents
every field. Guardrails: a global HALT switch, a per-job timeout that stops
the whole process tree, a cheap shell precheck before waking a model, and no
permission bypass.

```bash
npm run example -w runner     # one job against the stub CLI → data/example/usage.jsonl
HQ_WORKSPACE=runner/examples/workspace npm run hq -- run hello   # with Claude Code signed in
```

## License

[MIT](LICENSE)
