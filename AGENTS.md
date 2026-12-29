# sigma-storm-wallet: agent instructions

This project uses `spec-first-workflow` as an **agent plugin**
(`.agents/plugins/spec-first/`).

## Spec-first

- Installation: agent plugin at `.agents/plugins/spec-first/` (skills in
  `.agents/plugins/spec-first/skills/`, workflow docs in
  `.agents/plugins/spec-first/docs/`).
- Product knowledge: `GLOSSARY.md`, `docs/flows/`, `docs/rules/`,
  `docs/decisions/`, `docs/research/`, `docs/specs/`, `docs/prototypes/`.
- Harness status: **pending `startup`** — run the `startup` skill to confirm
  tech stack/frameworks, architecture seams, test frameworks, case-ID tagging,
  safe test commands, and tracker/board mapping before building tickets.
- Spec & coverage check: `node scripts/check-spec-first.mjs --mode=project`
  (add `--strict` once tests and harness are configured).
- Protection: `.github/CODEOWNERS` protects `GLOSSARY.md` and `docs/`; update
  owner handles during `startup`.
