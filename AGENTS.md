# sigma-storm-wallet: agent instructions

This project uses the **spec-first** Antigravity plugin (`spec-first`, linked
to `H:\repos\spec-first-workflow`).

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
- Spec & coverage check: `node scripts/check-spec-first.mjs --mode=project --strict --report -`.
- Protection & review: `.github/CODEOWNERS` protects `GLOSSARY.md` and `docs/`
  under `@VictorGVC` (solo-maintainer mode).
- Business rules guardrail: **Never** implement business rules or product logic
  without asking `@VictorGVC` first and confirming the governing `RULE-NNN` /
  `FLOW-NNN` records via `investigate` and `capture`.
- Cost guardrail: **Always** notify `@VictorGVC` and obtain explicit approval
  before any action that could incur Google Cloud billing or exceed no-cost
  Starter Tier / Always-Free limits.
