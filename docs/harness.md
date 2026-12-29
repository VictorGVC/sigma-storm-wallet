# Project harness: sigma-storm-wallet

Completed during `startup`. Links meaningful stack/architecture choices to `DEC-NNN` records.

## 1. Project mode and layout

- **Mode:** Greenfield
- **Repositories:** Single-repo (`VictorGVC/sigma-storm-wallet`)
- **Directory layout:** `src/{domain,application,adapters,app}/`, `tests/e2e/`, `docs/{flows,rules,decisions,research,specs,prototypes}/`, `scripts/`
- **Workflow install:** External `spec-first` Antigravity plugin
- **Skills path:** External plugin (`VictorGVC/spec-first-workflow`)

## 2. Tech stack and frameworks

| Concern | Choice | Decision record |
|---|---|---|
| Language & runtime | TypeScript / Node.js 22 | [DEC-001](decisions/DEC-001-tech-stack-and-hosting.md) |
| Package manager & build | npm / Next.js (App Router) + Tailwind CSS | [DEC-001](decisions/DEC-001-tech-stack-and-hosting.md) |
| Hosting | Google Cloud Run (Starter Tier, `folkloric-pact-r4flp`, `us-west2`; notify `@VictorGVC` before any billing) | [DEC-001](decisions/DEC-001-tech-stack-and-hosting.md) |
| Persistence & auth | Cloud Firestore (shared) + Firebase Auth (Google Sign-In) | [DEC-001](decisions/DEC-001-tech-stack-and-hosting.md) |
| Market data | Pluggable `MarketDataProvider` port + manual fallback | [DEC-001](decisions/DEC-001-tech-stack-and-hosting.md) |

## 3. Architecture and seams

- **Architectural style:** Modular monolith (Hexagonal / Ports & Adapters)
- **Domain vs. adapter boundaries:** Pure TypeScript domain core in `src/domain/`; Next.js, Firestore, Firebase Auth, and external quote/FX adapters in `src/adapters/` and `src/app/`
- **Architecture overview doc:** [docs/architecture.md](architecture.md)

## 4. Test and verification harness

- **Unit / domain seam runner:** Deferred (E2E only for now)
- **Integration / API seam runner:** Deferred (E2E only for now)
- **End-to-end / UI runner:** Playwright (`npm run test:e2e`)
- **Case-ID tagging convention:** `@RULE-NNN/E1`, `@FLOW-NNN/M`, `@FLOW-NNN/A1` (every E2E test attached to a business rule or flow case)
- **Fixtures & test isolation:** Stubbed auth seam, seeded in-memory/emulated Firestore, deterministic `MarketDataProvider`
- **Safe local check command(s):** `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm run test:e2e`
- **Spec & coverage check:** `node scripts/check-spec-first.mjs --mode=project --strict --report -`

## 5. Quality, CI, and protection

- **Lint / format / typecheck:** ESLint (`npm run lint`), Prettier (`npm run format:check`), `tsc --noEmit` (`npm run typecheck`)
- **CI checks on every PR:** `.github/workflows/spec-first.yml` and `.github/workflows/ci.yml` (lint, format check, typecheck, build, and Playwright E2E)
- **Protected knowledge paths:** `.github/CODEOWNERS` on `/GLOSSARY.md`, `/docs/flows/`, `/docs/rules/`, `/docs/decisions/`, `/docs/research/`
- **Independent rule/decision reviewers:** `@VictorGVC` (solo maintainer mode; external second-developer review unavailable unless a collaborator is added)

## 6. Tracker and baseline knowledge

- **Tracker & board:** GitHub Issues in `VictorGVC/sigma-storm-wallet` with label-based 6 lanes (`Backlog` = open without progress label, `investigate`, `implement`, `validate`, `blocked`, `Done` = closed); assignee `@VictorGVC`
- **Deploy gate label:** `awaiting-deploy` — after a PR merges, if changes are not yet deployed and verified live, apply `awaiting-deploy` and do **not** close the issue to `Done` until deployment is live and verified.
- **Issue template:** `.github/ISSUE_TEMPLATE/ticket.md`
- **Baseline knowledge:** Unverified spreadsheet observations in [docs/research/spreadsheet-baseline.md](research/spreadsheet-baseline.md); `GLOSSARY.md` terms and business rules require `investigate` + `capture` and explicit `@VictorGVC` confirmation before any implementation
