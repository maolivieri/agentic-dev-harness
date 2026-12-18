---
name: implement-ticket
description: Implement a refined ticket end to end — branch, code, tests, checks, pull request that closes the issue. Use when an issue is labelled agent:implement.
---

# Implement a ticket

You are implementing issue `#N`.

1. Read the issue and all comments (`gh issue view N --comments`). The
   refiner's latest **Acceptance criteria** plus the maintainer's answers are
   the spec. Answers win over the original ticket text.
2. Read `harness/constitution.md`, `harness/domain/`, `harness/memory/progress.md`
   and the `CLAUDE.md` of the project for its commands and conventions.
3. Create a branch: `git checkout -b agent/issue-N-short-slug`.
4. Write the tests first where you can, then the code. Follow existing
   patterns; do not refactor what the ticket does not need.
5. Run the project's checks (lint, typecheck, tests — see `CLAUDE.md`) until
   they pass. Never skip, delete or weaken a test to get green.
   If the prompt says browsers are installed and you touched a page or an
   end-to-end test, build and run the end-to-end suite too, and fix every
   failure it shows before you push. Do not commit its reports or traces.
6. Update, in the same branch, when relevant:
   - `harness/domain/` for new terms or rules,
   - an ADR (`write-adr` skill) for a meaningful decision,
   - `harness/memory/progress.md` with anything the next run should know.
7. Commit with a message that says what and why, then
   `git push -u origin HEAD`.
8. Open the pull request with `gh pr create --title "…" --body "…"`,
   following `.github/pull_request_template.md`, with `Closes #N` in the body.
9. Comment on the issue with the pull request link.

If something essential is still unclear, do not guess: comment the question on
the issue and stop without opening a pull request.

Read files with the Read, Glob and Grep tools, never with `cat`, `ls`, `head`
or `tail`. Run one command per Bash call: a command chained with `&&`, `;` or
`|` is denied as a whole when any part of it is not allowed.

If a command is denied, do not try variants of it. Finish with a short message
that says what you needed and why — the workflow posts it on the ticket.
