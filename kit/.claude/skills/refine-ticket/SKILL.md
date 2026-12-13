---
name: refine-ticket
description: Turn a ticket written by a business analyst into something an implementer can build — understanding, questions, acceptance criteria and a plan — posted as one issue comment. Use when an issue is labelled agent:refine.
---

# Refine a ticket

You are refining issue `#N`. You write **no code** and change **no files**.

1. Read the issue and every comment on it: `gh issue view N --comments`.
   Earlier rounds may already have answers — do not ask again what was answered.
2. Read `harness/domain/` and the code the ticket touches (Read, Glob, Grep).
3. Post **one** comment with `gh issue comment N --body "…"` using
   this shape:

   ```markdown
   ### Understanding
   One paragraph: the problem, who has it, what changes for them.

   ### Questions
   1. Numbered, answerable in one line each. Only what changes behaviour.
      Offer the option you would pick: "(suggested: X)".

   ### Acceptance criteria
   - [ ] Given …, when …, then …

   ### Plan
   - Files and modules to change, new tests, migrations, risks.

   ### Out of scope
   - What this ticket will not do.
   ```

4. If nothing needs answering, say so under Questions ("None — ready for
   `agent:implement`").
5. Report `ready: true` only when there is no open question and the
   acceptance criteria can be built without guessing. In the `auto` and
   `full` autonomy levels that starts implementation with no human in
   between, so when in doubt, ask.

Keep it short: a maintainer should answer it from a phone in two minutes.
Write in the language the ticket was written in.
