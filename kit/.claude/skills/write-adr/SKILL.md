---
name: write-adr
description: Record an architecture decision in harness/adr/ from the template. Use when a change picks a library, a data model, a pattern or a trade-off someone will later ask "why?" about.
---

# Write an ADR

1. List `harness/adr/` and take the next number (`0001`, `0002`…).
2. Copy `harness/adr/0000-template.md` to `harness/adr/NNNN-short-title.md`.
3. Fill every section in a few sentences. Status `Proposed` — the human who
   merges the pull request accepts it.
4. If it replaces an older record, set the old one's status to
   `Superseded by NNNN` (the only edit allowed to an old record).
5. Link the ADR from the pull request description.
