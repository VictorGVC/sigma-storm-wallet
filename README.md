# sigma-storm-wallet

Project initialized with [spec-first-workflow](https://github.com/VictorGVC/spec-first-workflow)
configured as a local agent plugin (`.agents/plugins/spec-first/`).

## Next step: run `startup`

Open this repository in your agent client and run the **`startup`** skill to
configure:

1. Project mode, layout, and `DEC-NNN` stack/framework choices
2. Architecture seams and initial `docs/architecture.md` (via `overview`)
3. Test frameworks, case-ID tagging (`RULE-NNN/E1`, `FLOW-NNN/M|A1`), and safe
   check commands in `docs/testing.md` / `docs/harness.md`
4. Tracker / GitHub Projects 6-lane mapping (`Backlog`, `Investigate`,
   `Implement`, `Validate`, `Blocked`, `Done`) and `.github/CODEOWNERS` handles

## Useful checks

```sh
node scripts/check-spec-first.mjs --mode=project --report -
```
