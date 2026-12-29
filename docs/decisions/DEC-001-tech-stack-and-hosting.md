# DEC-001 - Tech stack, shared Firestore database, and no-cost Cloud Run hosting

## Decision

Build **sigma-storm-wallet** as a **Next.js (App Router) + TypeScript + Tailwind CSS** web application hosted on **Google Cloud Run (Starter Tier)**, using **Cloud Firestore** as the primary shared database and **Firebase Auth (Google Sign-In)** for user-scoped data protection, with a pluggable market-data adapter (`MarketDataProvider`) behind hexagonal ports.

**Cost guardrail:** Remain strictly within no-cost Starter Tier / Always-Free boundaries; **never** enable billing, attach a billing account, or trigger paid services without notifying `@VictorGVC` and receiving explicit confirmation first.

## Context

- The application must be accessible from anywhere (including mobile) at zero initial hosting cost.
- The database must be shared with future companion apps while keeping personal financial data strictly private and authenticated.
- The repository must remain replicable so others can clone and deploy it to their own environment using environment variables and clean adapter boundaries.

## Alternatives considered

| Alternative | Why it was not chosen |
|---|---|
| Vercel Hobby + Supabase (PostgreSQL) | Strong SQL alternative, but Option A (Google Cloud Starter Tier + Firestore + Firebase Auth) fits the single Google ecosystem and Antigravity Apps deployment without credit-card setup. |
| Local-only Next.js + SQLite | Does not meet "accessed anywhere" or shared multi-app cloud database requirements. |
| React/Vite SPA + Python/FastAPI | Adds two-runtime deployment complexity unnecessary for a single Next.js modular monolith. |

## Consequences

- **Benefits:** Free Starter Tier hosting (up to 10 Cloud Run services, `.cloud.run` URL), shared Firestore database across future apps, built-in Google Sign-In, and clean port interfaces in `src/domain/` and `src/application/` so storage or hosting can be swapped if needed.
- **Costs & limits accepted:** Starter Tier caps Cloud Run at 1 max instance per service (cold start when scaling from zero), 10 services total, no custom third-party domains, and no Secret Manager without upgrading to billing. Firestore is document-oriented rather than relational SQL.
- **Replicability requirement:** All Firebase/GCP project IDs and market-data endpoints must be configured via environment variables and documented for self-deployment by others.

## Related documents

- [Architecture overview](../architecture.md)
- [Project harness](../harness.md)
- [Testing contract](../testing.md)

## Open questions

None — connected to free **Google Cloud Starter Tier** project `folkloric-pact-r4flp` (region `us-west2`, account `kickdfgh@gmail.com`; no billing attached).

## Record details

| Field | Value |
|---|---|
| Owner | @VictorGVC |
| Last changed in | [PR #1](https://github.com/VictorGVC/sigma-storm-wallet/pull/1) |
