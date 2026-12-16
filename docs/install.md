# Install the kit in a repository

## 1. Copy the files

From a clone of this repository:

```bash
npm run init -- ../your-repo            # or: node cli/src/bin.mjs init ../your-repo
npm run init -- ../your-repo --dry-run  # see what would change first
```

or straight from GitHub, without cloning:

```bash
npx github:maolivieri/agentic-dev-harness init
```

The installer never clobbers your work:

| File | When it already exists |
| --- | --- |
| `CLAUDE.md` | gets one `@harness/HARNESS.md` import line appended |
| `.claude/settings.json` | the kit's allow/deny rules are merged in; yours stay |
| `harness/memory/progress.md`, `harness/domain/glossary.md`, `harness/domain/rules.md` | never touched — they belong to the project |
| anything else | skipped, unless `--force` |

Running it twice changes nothing.

In a terminal it asks how autonomous the agents should be (`gated`, `auto` or
`full` — see [workflow.md](workflow.md#autonomy-levels)); pass
`--autonomy <level>` to skip the question. Change it later with the
repository variable `HARNESS_AUTONOMY`.

## 2. Make it yours

- **`CLAUDE.md`** — what the project is, the layout, and the exact commands an
  agent must run before finishing.
- **`harness/domain/`** — the glossary and business rules, in the words of
  whoever writes tickets.
- **`.github/workflows/agents.yml`** — the `setup` command and the
  `allowed_tools` for your stack (defaults assume Node.js and npm).

## 3. Connect GitHub (once per repository)

1. Install the [Claude GitHub app](https://github.com/apps/claude) on the
   repository. Pull requests it opens trigger your CI; ones opened with the
   default `GITHUB_TOKEN` would not.
2. Add **one** repository secret:
   - `CLAUDE_CODE_OAUTH_TOKEN` — a Claude Pro/Max subscription; generate it
     with `claude setup-token`; or
   - `ANTHROPIC_API_KEY` — an API key; set a spend limit on the console.
3. Create the labels:

   ```bash
   gh label create agent:refine    --color 1d76db
   gh label create agent:implement --color 5319e7
   gh label create agent:review    --color 0e8a16
   gh label create agent:fix       --color d93f0b
   gh label create ticket          --color c5def5   # applied by the ticket template
   ```

4. Protect the default branch: require the CI checks and one approving
   review, and do not allow bypassing.
5. If this kit lives in a private repository, allow other repositories to use
   its workflows: *Settings → Actions → General → Access*.

Nothing calls a model until someone applies an `agent:*` label or opens a pull
request.

## Settings without a commit

Repository variables (*Settings → Secrets and variables → Actions →
Variables*, or `gh variable set NAME --body VALUE`) override what `init`
wrote, so upgrading with `--force` never loses them:

| Variable | Default | What it does |
| --- | --- | --- |
| `HARNESS_AUTONOMY` | the level chosen at install | `gated`, `auto` or `full` — see [workflow.md](workflow.md#autonomy-levels) |
| `HARNESS_IMPLEMENT_MAX_TURNS` | `150` | turn cap for implement and fix runs |
| `HARNESS_BROWSERS` | none | Playwright browsers (e.g. `chromium`) installed for implement and fix runs, so the agent runs the end-to-end tests before it pushes. `init` suggests it when the project uses Playwright |
