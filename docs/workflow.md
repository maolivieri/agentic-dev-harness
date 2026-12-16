# The workflow, step by step

Every step that calls a model starts from something a human did: applying a
label or opening a pull request. Labels are the gates; only people with write
access can apply them.

```mermaid
sequenceDiagram
    autonumber
    actor BA as Author (human)
    actor M as Maintainer (human)
    participant GH as GitHub
    participant R as Refiner
    participant I as Implementer
    participant CI as CI
    participant V as Reviewer

    BA->>GH: Open issue from the Ticket template
    M->>GH: Label agent:refine
    GH->>R: agent-refine.yml
    R->>GH: Comment: understanding, questions, criteria, plan
    M->>GH: Answer in a comment
    opt Still unclear
        M->>GH: Label agent:refine again
        GH->>R: New round, reads the answers
    end
    M->>GH: Label agent:implement
    GH->>I: agent-implement.yml
    I->>GH: Branch agent/issue-N-… + pull request "Closes #N"
    GH->>CI: lint, typecheck, tests
    GH->>V: agent-review.yml
    V->>GH: Inline comments + summary (never approves)
    opt CI failed or findings to fix
        M->>GH: Label agent:fix
        GH->>I: agent-fix.yml
        I->>GH: Commits on the same branch + "fixed / not fixed" summary
    end
    M->>GH: Review, request changes or approve
    M->>GH: Merge
```

## Autonomy levels

The diagram above is `gated`, the default. Two other levels take the human
out of the middle — never out of the end:

```mermaid
flowchart LR
    O[Ticket opened] -->|full| R
    L[agent:refine] -->|gated, auto, full| R[Refiner]
    R -->|questions| Q[agent:needs-answers]
    Q -->|maintainer replies<br/>auto, full| R
    Q -->|maintainer re-labels<br/>gated| R
    R -->|ready<br/>auto, full| I[Implementer]
    H[agent:implement] --> I
    I --> PR[Pull request] --> M[Human review & merge]
```

| Level | Human steps before the PR |
| --- | --- |
| `gated` | apply `agent:refine`, answer, apply `agent:implement` |
| `auto` | apply `agent:refine`, answer questions if there are any |
| `full` | answer questions if there are any |

Set it at install (`init --autonomy auto`) or change it later without a
commit: `gh variable set HARNESS_AUTONOMY --body full`. "Ready" comes from a
schema-validated answer the refiner returns (`--json-schema`), not from
parsing its comment.

## Fixing a pull request

`agent:fix` on an agent's pull request starts the implementer on the same
branch. Before the model is called, the workflow:

1. waits (up to 25 min) for the **required** checks still running, then passes
   the failed ones, with links, into the prompt — so the agent never fixes
   while CI is still deciding;
2. merges the base branch into the branch locally, so the fix runs on current
   code; on a conflict it stops short and the agent reports it instead of
   resolving it.

### End-to-end tests before the push

Without a browser on its runner the agent cannot run the end-to-end suite, so
CI finds the failures one per fix round. Set `HARNESS_BROWSERS=chromium` and
the implement and fix runs install it first (cached, retried, falling back to
the browser without system packages). The prompt tells the agent whether the
install worked; a failed install never fails the run, and CI stays the judge.

One limit GitHub sets: a label applied to a pull request that is **behind**
its base runs the workflow file of the old merge. If `agent:fix` does nothing,
click *Update branch* and apply the label again.

Every run writes turns, duration, estimated cost and denied commands to the
job summary.

## What each agent may do

| | Refiner | Implementer | Reviewer |
| --- | --- | --- | --- |
| Starts on | label `agent:refine` | label `agent:implement` | PR opened, ready, or label `agent:review` |
| Reads the repo | ✅ | ✅ | ✅ |
| Edits files | ❌ | ✅ (not `.github/`, `.claude/`, the constitution) | ❌ |
| Runs project commands | ❌ | ✅ allowlist (`npm run …`, tests) | ❌ |
| Pushes | ❌ | ✅ its own branch, never force, never the default branch | ❌ |
| Comments | issue | issue + opens the PR | PR (inline + summary) |
| Approves / merges | ❌ | ❌ | ❌ |
| GitHub token | `contents: read` | `contents: write` | `contents: read` |
| Turn cap / timeout | 20 / 15 min | 80 / 45 min | 25 / 20 min |

Three layers keep those limits, so no single one has to be perfect:

1. **The prompt** — the role, the skill and `harness/constitution.md`.
2. **The tool allowlist** — `--allowedTools` / `--disallowedTools` in each
   reusable workflow, plus the repository's `.claude/settings.json`. Tests in
   `cli/test/workflows.test.ts` fail if a change widens them.
3. **GitHub itself** — the job's token permissions and branch protection on
   the default branch (required CI + one human approval). Even an agent that
   ignored its prompt could not merge.

## Where the knowledge lives

The agents start every run cold. What they know comes from files in the
repository, which is why the kit is mostly documents:

```mermaid
flowchart LR
    T[Ticket + comments] --> A((Agent run))
    C[CLAUDE.md<br/>project contract] --> A
    K[harness/constitution.md<br/>non-negotiables] --> A
    D[harness/domain/<br/>glossary + rules] --> A
    S[.claude/skills/<br/>procedures] --> A
    A --> P[Pull request]
    A --> ADR[harness/adr/<br/>decisions]
    A --> MEM[harness/memory/<br/>lessons]
    MEM -. next run .-> A
    ADR -. next run .-> A
```
