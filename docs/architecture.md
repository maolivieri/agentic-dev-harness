# Architecture

## The app

Volunteer scheduling for church ministries. One church per deployment (no
multi-tenancy yet), no login yet — both are planned tickets.

```
Browser ── form POST ──▶ Server action (app/src/app/actions.ts)
                           │ validate (zod)
                           ▼
                         Repo (app/src/data/repo.ts) ── reads facts ──▶ SQLite (Drizzle)
                           │
                           ▼
                         Rules (app/src/domain/schedule.ts) — pure
                           │ errors block · warnings are returned
                           ▼
                         redirect back with ?error= / ?warning=
```

**Stack:** Next.js (App Router, server components, server actions) ·
TypeScript · Drizzle ORM · SQLite via better-sqlite3 · zod · Vitest ·
Playwright.

### Data model

| Table | Meaning |
| ----- | ------- |
| `ministries` | Worship, media, welcome… |
| `roles` | A role in a ministry, with `needed` = people per event |
| `volunteers` | A person who serves |
| `volunteer_roles` | Which roles a volunteer can take |
| `unavailability` | Days a volunteer cannot serve |
| `events` | A service: title, `date` (YYYY-MM-DD), `time` (HH:MM) |
| `assignments` | Volunteer × role × event |

Every role of every ministry is a slot at every event. Choosing which
ministries serve at an event is a future ticket.

### Rules (`app/src/domain/schedule.ts`)

| Situation | Level |
| --------- | ----- |
| Volunteer does not serve in that role | error — blocked |
| Same volunteer, same role, same event | error — blocked |
| Volunteer already serves in another role at that event | warning |
| Volunteer marked that day as unavailable | warning |

Warnings do not block: a leader of a small team often has no alternative.
Candidates for a slot are ranked: no warnings first, then whoever served
least that month, then by name.

### Why these choices

- **Rules as pure functions.** The checks a leader sees are the checks the
  tests cover; an agent can change a rule by changing one function and its
  tests, without touching pages or SQL.
- **Server actions + plain forms.** Fewer moving parts than an API + client
  state; every feature works without client JavaScript.
- **SQLite.** One file, no server, enough for one church. Moving to Postgres
  is a schema-compatible change in Drizzle if a deployment ever needs it.
- **Dates as text.** A service at 10:00 is at 10:00 regardless of where the
  server runs; storing wall-clock values avoids timezone shifts.

## The runner

`runner/` runs Claude Code headless (`claude -p`) from config
(`hq.config.yaml`): on demand, on a cron schedule or when files change. Each
run is recorded (output, status, duration) and each model run appends one line
to `usage.jsonl` with tokens and cost. Guardrails: HALT file, per-job timeout
that kills the whole process group, a shell precheck before waking a model,
permission mode per job (`bypassPermissions` rejected by the schema).

## Not built yet (tickets)

Login and roles (leader vs volunteer) · public read-only schedule link ·
reminders (email, then WhatsApp) · repertoire and chords per service ·
process sheets and files per ministry · mobile (PWA) · sound-desk integration ·
choosing ministries per event.
