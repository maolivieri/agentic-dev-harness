# Agentic harness — operating manual

This repository uses [agentic-dev-harness](https://github.com/maolivieri/agentic-dev-harness).
Every agent working here reads this file (it is imported by `CLAUDE.md`) and
[`constitution.md`](constitution.md) before doing anything.

## The flow

```
ticket (human) → refine (agent asks) → answers (human) → implement (agent, PR + tests)
              → CI + review (agent comments) → review & merge (human)
```

Labels are the gates. Only people with write access can apply them, and every
step that costs a model call starts from one of them.

| Label             | Applied by | What happens                                                        |
| ----------------- | ---------- | ------------------------------------------------------------------- |
| `agent:refine`    | human      | The **refiner** reads the ticket and the code, then comments: its understanding, numbered questions, acceptance criteria, a plan. It writes no code. |
| `agent:implement` | human      | The **implementer** opens a branch and a pull request with tests that closes the ticket. |
| `agent:review`    | human      | The **reviewer** comments on a pull request again (it also runs when a PR is opened). |
| `agent:fix`       | human      | On an agent's pull request: the **implementer** fixes what CI and the reviewer found, on the same branch, and says what it fixed or why not. |

The workflow removes the label when the run ends, so applying it again starts
a new round. When the refiner leaves questions open, the issue gets
`agent:needs-answers`.

## Autonomy

How much a human gates **before** the pull request. Set at install
(`--autonomy`), changed any time with the repository variable
`HARNESS_AUTONOMY`. Merging is always human, in every level.

| Level   | Refinement starts when…                       | A maintainer's reply to the questions… | Implementation starts when…                  |
| ------- | --------------------------------------------- | -------------------------------------- | -------------------------------------------- |
| `gated` | a maintainer applies `agent:refine`           | does nothing until `agent:refine` again | a maintainer applies `agent:implement`       |
| `auto`  | a maintainer applies `agent:refine`           | starts a new round                     | the refiner reports the ticket ready, or `agent:implement` |
| `full`  | a ticket is opened (by someone with write access) | starts a new round                 | the refiner reports the ticket ready, or `agent:implement` |

## Roles

| Role        | Who                                    | Skill                      |
| ----------- | -------------------------------------- | -------------------------- |
| Author      | human (writes the ticket like a BA)    | —                          |
| Refiner     | agent, [`refiner`](../.claude/agents/refiner.md)         | `refine-ticket`            |
| Implementer | agent, [`implementer`](../.claude/agents/implementer.md) | `implement-ticket`, `fix-pr`, `write-adr` |
| Reviewer    | agent, [`reviewer`](../.claude/agents/reviewer.md)       | `review-pr`                |
| Maintainer  | human (answers, reviews, merges)       | —                          |

An agent never merges, never approves a pull request, never pushes to the
default branch and never changes repository settings. Branch protection on the
default branch (required CI + one human approval) enforces this outside the
prompt.

## Where things live

| Path                     | What                                                                  |
| ------------------------ | --------------------------------------------------------------------- |
| `harness/constitution.md`| Non-negotiable rules for every agent.                                 |
| `harness/domain/`        | Glossary and business rules, in the language of the ticket author. Points at the code that implements each rule. |
| `harness/adr/`           | Architecture decision records — one file per decision, append-only.   |
| `harness/specs/`         | Refined tickets that grew into specs (`NNNN-short-title.md`).         |
| `harness/memory/`        | What the agents learned across runs: `progress.md`, gotchas.          |
| `harness/evals/`         | Cases that check the agents themselves (does the refiner ask the right questions?). |
| `.claude/skills/`        | The procedures each role follows.                                     |
| `.claude/agents/`        | The role definitions (subagents).                                     |
| `.claude/settings.json`  | What agents may and may not run.                                      |

## Before you finish any run

1. The project's checks pass (see `CLAUDE.md` for the commands).
2. New behaviour has a test; a bug fix has a test that failed before the fix.
3. A meaningful decision has an ADR (`write-adr` skill).
4. Anything the next run should know is in `harness/memory/progress.md`.
