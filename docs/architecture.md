# Architecture: sigma-storm-wallet

This document summarizes the agreed architectural boundaries for **sigma-storm-wallet** (see [DEC-001](decisions/DEC-001-tech-stack-and-hosting.md)). Canonical behavioral authority lives in `GLOSSARY.md`, `docs/flows/`, `docs/rules/`, and `docs/decisions/`.

## Architectural style: Modular Monolith (Hexagonal / Ports & Adapters)

```mermaid
flowchart TD
    UI["Next.js App Router UI and API (src/app/)"] --> APP["Application Use Cases (src/application/)"]
    APP --> DOM["Pure Portfolio and Rebalance Domain (src/domain/)"]
    APP --> PORT_DB["PortfolioRepository Port"]
    APP --> PORT_MKT["MarketDataProvider Port"]
    APP --> PORT_AUTH["AuthContext / User Identity Port"]
    PORT_DB -.-> FS["Cloud Firestore Adapter (src/adapters/firestore/)"]
    PORT_DB -.-> MEM["In-Memory / Fixture Adapter (tests)"]
    PORT_MKT -.-> MKT["Live Quote and USDBRL Adapter (src/adapters/market-data/)"]
    PORT_MKT -.-> STUB_MKT["Stub MarketData Adapter (tests)"]
    PORT_AUTH -.-> FB_AUTH["Firebase Auth Adapter (src/adapters/auth/)"]
```

## Module seams & directory layout

| Layer | Path | Responsibility | Allowed dependencies |
|---|---|---|---|
| **Domain** | `src/domain/` | Allocation hierarchy, multi-currency FX math, target weights, rebalancing & share allocation math (only once rules are confirmed) | Pure TypeScript only (zero Next.js, Firebase, or network imports) |
| **Application** | `src/application/` | Use cases (portfolio read/write, target updates, contribution simulation, import/export) | `src/domain/` and port interfaces only |
| **Adapters** | `src/adapters/` | Firestore persistence, Firebase Auth verification, live quote & FX providers, test fakes | External SDKs (`firebase`, `firebase-admin`, HTTP clients) implementing application ports |
| **Delivery** | `src/app/` | Next.js App Router pages, components, server actions / route handlers | `src/application/` and DI wiring |
| **E2E Tests** | `tests/e2e/` | Playwright specs tagged with `RULE-NNN/E1` and `FLOW-NNN/M\|A1` | Public UI/HTTP seams + deterministic test fixtures |

## Shared database & replicability boundaries

- **Multi-app shared Firestore:** Collections used by `sigma-storm-wallet` should live under clear, user-scoped paths (e.g. `users/{uid}/...` or documented shared portfolio collections protected by Firestore Security Rules matching `request.auth.uid == userId`) so companion apps can share data safely without cross-user leakage.
- **Replicability:** Configuration uses `.env.example` + Firebase config variables rather than hardcoded project IDs.

## Gaps and drift

- **Current state:** Greenfield repository; `src/` and `tests/e2e/` do not exist yet (`startup` phase).
- **Intended rules/flows:** None confirmed yet; spreadsheet observations are staged as unverified hypotheses in [spreadsheet-baseline.md](research/spreadsheet-baseline.md).
