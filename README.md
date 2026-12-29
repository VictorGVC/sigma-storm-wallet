# sigma-storm-wallet

Portfolio allocation and rebalancing planner, initialized with
[spec-first-workflow](https://github.com/VictorGVC/spec-first-workflow)
enabled as the **`spec-first`** Antigravity plugin.

## Engineering harness (`startup` complete)

- **Stack & hosting:** [DEC-001](docs/decisions/DEC-001-tech-stack-and-hosting.md)
- **Architecture seams:** [docs/architecture.md](docs/architecture.md)
- **Testing contract:** [docs/testing.md](docs/testing.md)
- **Full harness & tracker mapping:** [docs/harness.md](docs/harness.md)
- **Setup template:** copy `.env.example` to `.env.local` and configure your Firebase project credentials.

## Useful checks

```sh
npm run lint
npm run format:check
npm run typecheck
npm run test:e2e
node scripts/check-spec-first.mjs --mode=project --strict --report -
```
