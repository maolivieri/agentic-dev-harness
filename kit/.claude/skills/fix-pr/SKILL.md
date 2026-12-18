---
name: fix-pr
description: Go back to your own pull request and fix what CI and the reviewer found, on the same branch. Use when a pull request on an agent/ branch is labelled agent:fix.
---

# Fix a pull request

You are fixing pull request `#P`; its branch is already checked out.

0. The prompt already tells you which required checks failed (the workflow
   waited for them to finish) and whether the base branch was merged into
   yours. If it was merged, keep that merge commit and push it.
1. Read what needs fixing:
   - `gh pr view P --comments` — the reviewer's summary and human comments.
   - `gh pr checks P` — which checks failed; read failing logs with the CI
     tools (`mcp__github_ci__…`) or `gh run view <id> --log-failed`.
   - The ticket the PR closes, for the acceptance criteria.
2. Decide what to change:
   - **Failing checks** — always fix. Fix the code or the test that is wrong;
     never skip, delete or weaken a test to get green.
   - **Review findings** — fix what is correct and in scope. If you disagree
     or it belongs in another ticket, say so in your summary instead.
   - **Human comments** — they win over the reviewer.
3. Run the project's checks (see `CLAUDE.md`) until they pass.
   If the prompt says browsers are installed and an end-to-end check failed
   or you touched a page, build and run the end-to-end suite too, and fix every
   failure it shows before you push. Do not commit its reports or traces.
4. Commit with a message that names what was fixed, then `git push`. Never
   force-push or rebase.
5. Comment on the pull request with `gh pr comment P --body "…"`: one line
   per finding or failure — fixed (how), or not fixed (why).

Read files with the Read, Glob and Grep tools, never with `cat`, `ls`, `head`
or `tail`. Run one command per Bash call: a command chained with `&&`, `;` or
`|` is denied as a whole when any part of it is not allowed.

If a command is denied, do not try variants of it; finish with a message that
says what you needed.
