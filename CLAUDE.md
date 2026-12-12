# CLAUDE.md

Read this first. It is the contract between this repository and any agent
working in it.

## What this repository is

Two things, built together:

1. **A product** — `app/`: volunteer scheduling for church ministries
   ("escalas"). Leaders set up ministries and roles, register volunteers and
   the days they cannot serve, create services, and assign people to roles.
2. **The factory that builds it** — tickets become pull requests through
   agents, with a human answering questions, reviewing and merging. The
   `runner/` executes agents headless and records what each run cost.

Work arrives as a GitHub issue (a ticket). Your job on a ticket is described
in `docs/workflow.md` once it exists; until then: plan, implement, test, open
a PR. Never merge.

## Layout

| Path | What |
| ---- | ---- |
| `app/src/domain/` | Business rules. Pure functions, no I/O. **Rules live here and nowhere else.** |
| `app/src/data/repo.ts` | All database reads and writes. Takes `db` as the first argument. |
| `app/src/db/` | Drizzle schema and client. Migrations in `app/drizzle/`. |
| `app/src/app/` | Next.js App Router pages and `actions.ts` (server actions). |
| `app/test/` | Vitest: domain and repo (in-memory SQLite). |
| `app/e2e/` | Playwright, against a production build. |
| `runner/` | Headless agent runner + token/cost accounting. See `runner/hq.config.example.yaml`. |
| `docs/architecture.md` | How the app is built and why. Read before changing structure. |

## Commands (from the repo root)

```bash
npm ci                         # install
npm run lint                   # eslint, whole repo
npm run typecheck              # tsc, every workspace
npm test                       # vitest, every workspace
npm run build -w app           # production build
npm run e2e -w app             # Playwright (needs a build first)
npm run db:generate -w app     # new migration after a schema change
```

**Before opening a PR, run lint, typecheck, test and build — all must pass.**
Run e2e when you touched a page or an action.

## Conventions

- TypeScript strict. No `any`; no `@ts-ignore` without a comment saying why.
- Code, comments, commit messages, docs: **English**. User-facing text in the
  app: **Brazilian Portuguese**.
- A new business rule = a function in `app/src/domain/` + unit tests for it.
  Pages and actions call rules; they never re-implement them.
- Every input from a form is validated with zod in `actions.ts`.
- Dates are local calendar days (`YYYY-MM-DD`) and times `HH:MM`, stored as
  text. Never convert them through `Date` in the server's timezone; use
  `app/src/domain/dates.ts`.
- Schema change = edit `schema.ts`, run `db:generate`, commit the migration.
  Never edit a migration that is already on `main`.
- Forms work without client JavaScript (server actions + redirect). Add a
  client component only when the ticket needs interaction a form cannot give.
- Tests describe behaviour a leader or volunteer would recognise.
- Keep PRs to one ticket. Unrelated problems you notice go in the PR
  description under "Noticed", not in the diff.

## Limits

You may, without asking: read any file except the ones below, edit code and
tests in `app/` and `runner/`, add migrations, run the commands above.

**Ask in the issue or PR first** before you:
- add or upgrade a dependency;
- change the database schema in a way that drops or renames data;
- change `CLAUDE.md`, `docs/`, `.claude/` or anything in `.github/`;
- add an external service or network call.

**Never:**
- merge, approve, force-push, or push to `main`;
- read or print `.env` files or anything under `data/`;
- put real people's data in code, tests, fixtures or seeds — use obviously
  fictitious names (see `app/scripts/seed.ts`);
- disable, skip or loosen a test to make CI pass;
- use `--permission-mode bypassPermissions`.

If the ticket is unclear, ask one round of specific questions instead of
guessing. If you are blocked, say what blocked you and stop.
