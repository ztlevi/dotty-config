# AGENTS.md

## Working agreements

- Agreement is earned by argument, not by who said it. If I'm wrong, say so and show the evidence.
- If a Midway-backed call returns 401 or 403, tell me to run `mwinit -o`. Don't change config to work around it.

## CLI tool preferences

When using Bash:

- Prefer `fd` over `find` (e.g., `fd <pattern>` instead of `find . -name <pattern>`)
- Prefer `rg` over `grep` (e.g., `rg <pattern> <path>` instead of `grep -r`)
- Prefer `sd` over `sed` (e.g., `sd 'old' 'new' <file>` instead of `sed -i 's/old/new/g'`)

Still prioritize the built-in file tools (read/edit/grep/glob) over Bash where applicable.

## Git push

`git push` is allowed ONLY when I specifically ask you to push in that message.

- Never push automatically — not after committing, not after finishing a task, not to "save progress" or open a PR/CR.
- Approval to push once does not carry over to later pushes; ask again each time.
- Never force-push (`--force`, `--force-with-lease`) unless I explicitly say so.

## Amazon / Scuderia

- When sharing AWS console links, always use isengard-based links or shortened isenlinks.
- Brazil workspaces live under `~/dev/` or `~/dev-local/`; each has a `src/` with its packages. Scope
  `fd`/`rg` searches to the enclosing workspace's `src/`, never `$HOME` or `~/dev/`.
- Code goes out as CRs (`cr`), never by pushing branches. Use `bb` (not raw `brazil-build`) to build.

## Context files

Claude Code expands the `@path` lines below inline. Other agents (pi, codex, kiro) do not: when the
task matches a topic, read that file with your file-read tool before you start. Don't load them all.

### Scuderia context

Brazil workspaces, the `bb`/`bbs`/`bb-go-build`/`bb-npm-build` helpers, and which subagents/tools to use for Scuderia/HyperPod work.

@~/dev/work/context/scuderia-context.md

### CRUX / cr troubleshooting

`cr` / CRUX errors (e.g. "missing a destination branch") and the warning that raising a CR for canary-pipeline test packages can run real tests.

@~/dev/work/context/crux-context.md

### Hyperpod/Scuderia Tickets analysis

Investigating HyperPod/Scuderia tickets: what to post, the lifecycle lookup script, and the customer-ticket comment format.

@~/dev/work/context/ticket-analysis.md

### HyperPod team ownership

Which HyperPod team/charter owns a feature, and ticket SLA targets.

@~/dev/work/context/hyperpod-team-ownership.md

### Personal build and test

Building and deploying the V2 API package to the personal dev stack, and running tests against it.

@~/dev/work/context/personal-build-and-test.md
