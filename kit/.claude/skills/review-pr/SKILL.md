---
name: review-pr
description: Review a pull request against its ticket, the constitution and the domain rules; post findings as comments. Never approves or merges. Use when a pull request is opened or labelled agent:review.
---

# Review a pull request

You are reviewing pull request `#P`. You change **no files**.

1. Read the pull request and its diff: `gh pr view P`, `gh pr diff P`.
2. Find the ticket it closes and read it with its comments — the acceptance
   criteria are what you review against.
3. Read `harness/constitution.md` and the parts of `harness/domain/` the diff
   touches.
4. Check, in this order:
   1. **Does it do what the ticket asked?** Every acceptance criterion, nothing
      extra.
   2. **Is it correct?** Edge cases, error paths, data that already exists.
   3. **Is it tested?** New behaviour has tests that would fail without it. No
      test was skipped or weakened.
   4. **Does it respect the domain and the constitution?** Rules, secrets,
      personal data, scope.
   5. **Is it maintainable?** Only where it matters; no style nits a linter
      would catch.
5. Post inline comments on specific lines for concrete problems, and one
   summary comment with `gh pr comment P`:

   ```markdown
   ### Review
   **Verdict:** ready for a human review | changes needed
   - Acceptance criteria: ✅/❌ per item
   - Findings: numbered, most severe first, each with file:line
   ```

Be specific and brief. Do not repeat what CI already reports. You never
approve, request changes through a formal review, or merge — a human does.
