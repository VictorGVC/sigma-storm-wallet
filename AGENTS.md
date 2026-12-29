# sigma-storm-wallet: agent instructions

This project uses the **spec-first** Antigravity plugin (`spec-first`,
[spec-first-workflow](https://github.com/VictorGVC/spec-first-workflow)).

## Spec-first

- Installation: external agent plugin (`spec-first`, `VictorGVC/spec-first-workflow`);
  workflow docs and skills live in the plugin directory.
- Product knowledge: `GLOSSARY.md`, `docs/flows/`, `docs/rules/`,
  `docs/decisions/`, `docs/research/`, `docs/specs/`, `docs/prototypes/`.
- Harness status: **configured (`startup` complete)** — see [docs/harness.md](docs/harness.md),
  [docs/architecture.md](docs/architecture.md), [docs/testing.md](docs/testing.md),
  and [DEC-001](docs/decisions/DEC-001-tech-stack-and-hosting.md).
- Tracker & lanes: GitHub Issues in `VictorGVC/sigma-storm-wallet` using label-based
  6-lane mapping (`Backlog` = open without progress label, `investigate`,
  `implement`, `validate`, `blocked`, `Done` = closed); default assignee `@VictorGVC`.
- Deploy gate label: `awaiting-deploy` — after a PR merges, if changes are not yet
  deployed and verified live, apply `awaiting-deploy` and do **not** close the issue
  to `Done` until deployment is live and verified.
- Spec & coverage check: `node scripts/check-spec-first.mjs --mode=project --strict --report -`.
- Protection & review: `.github/CODEOWNERS` protects `GLOSSARY.md` and `docs/`
  under `@VictorGVC` (solo-maintainer mode).
- Business rules guardrail: **Never** implement business rules or product logic
  without asking `@VictorGVC` first and confirming the governing `RULE-NNN` /
  `FLOW-NNN` records via `investigate` and `capture`.
- Cost guardrail: **Always** notify `@VictorGVC` and obtain explicit approval
  before any action that could incur Google Cloud billing or exceed no-cost
  Starter Tier / Always-Free limits.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
