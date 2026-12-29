# sigma-storm-wallet: agent instructions

This project uses the **spec-first** Antigravity plugin (`spec-first`, linked
to `H:\repos\spec-first-workflow`).

## Spec-first

- Installation: agent plugin (`spec-first` enabled in Antigravity plugins;
  workflow docs and skills live in the plugin directory).
- Product knowledge: `GLOSSARY.md`, `docs/flows/`, `docs/rules/`,
  `docs/decisions/`, `docs/research/`, `docs/specs/`, `docs/prototypes/`.
- Harness status: **pending `startup`** — run the `startup` skill to confirm
  tech stack/frameworks, architecture seams, test frameworks, case-ID tagging,
  safe test commands, and tracker/board mapping before building tickets.
- Spec & coverage check: `node scripts/check-spec-first.mjs --mode=project`
  (add `--strict` once tests and harness are configured).
- Protection: `.github/CODEOWNERS` protects `GLOSSARY.md` and `docs/`; update
  owner handles during `startup`.
