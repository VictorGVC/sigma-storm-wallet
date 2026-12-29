---
applyTo: "GLOSSARY.md,docs/flows/**,docs/rules/**,docs/decisions/**,docs/research/**"
---

These product knowledge documents are human-owned. Follow `docs/knowledge.md`,
`docs/process.md`, and `skills/workflow-context.md` for full schemas, review
gates, and tracker rules.

- **Approval & review:** Use `glossary`, `flow`, `rule`, or `decision` and
  obtain per-file human approval before writing (an explicit full-draft request
  permits pending-review drafts only). Normative rule and decision changes
  require independent second-developer review before implementation;
  `Verification`-only test-link updates are reviewed with the build PR.
- **Identity & metadata:** Use permanent IDs (`RULE-NNN`, `FLOW-NNN`, `DEC-NNN`)
  in titles and filenames; never reuse IDs or delete obsolete records silently
  (`Retired in <PR/DEC>`). Put only `Owner` and `Last changed in` under
  `## Record details` at the bottom.
- **Format & links:** Keep content first (`Given / When / Then` examples and
  alternative paths with concrete values, standalone flow summaries, real
  flow-step links, reciprocal `Supersedes`/`Superseded by` decision links, and
  explicit `No linked check` gaps). Keep quotes, withdrawn drafts, brownfield
  hypotheses, and review history in `docs/research/` or the issue.
- **Verification:** Run `scripts/check-spec-first.mjs` when present to verify
  IDs, links, schemas, and test-tag coverage.
