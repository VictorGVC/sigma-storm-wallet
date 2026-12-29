# Testing: sigma-storm-wallet

All tests cite human-confirmed case IDs (`RULE-NNN/E1`, `FLOW-NNN/M`, `FLOW-NNN/A1`) and assert expected values directly from those records.

## Test levels & runners

- **Current active level:** **End-to-end (Playwright)** only (`tests/e2e/`). Every E2E test must be attached to at least one `RULE-NNN/E*` or `FLOW-NNN/M|A*` case ID.
- **Unit / integration runners:** Deferred (not configured yet; pure `src/domain/` seams allow adding a unit runner later without refactoring).

## Case-ID tagging convention

Tag every Playwright test in its title or `{ tag }` metadata so `scripts/check-spec-first.mjs` matches it automatically:

```ts
test("FLOW-001/M - compute portfolio distribution and aporte", { tag: ["@FLOW-001/M", "@RULE-001/E1"] }, async ({ page }) => {
  // ...
});
```

## Fixtures, seams & isolation

- **Auth seam:** E2E runs use a deterministic test-auth mode / Firebase Auth Emulator (never real user credentials).
- **Persistence seam:** In-memory or Firestore Emulator seeded per test so runs are isolated and repeatable.
- **Market data & FX seam:** Stubbed `MarketDataProvider` returning fixed asset quotes and `USDBRL` exchange rates (never live external scrapes during automated tests).

## Safe check commands (`test-run`)

| Check | Command |
|---|---|
| Spec-first knowledge & coverage | `node scripts/check-spec-first.mjs --mode=project --strict --report -` |
| Lint | `npm run lint` |
| Format check | `npm run format:check` |
| Typecheck | `npm run typecheck` |
| E2E tests | `npm run test:e2e` |
