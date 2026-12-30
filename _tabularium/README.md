# _tabularium - Tabularium state for this workspace

Written by the tabularium skill. One job: hold the seals, the file manifest and the concordance.

- `ledger.jsonl`: append-only seals, each chained to the one before by SHA-256. Never edit it by hand; commit it.
- `manifest.json`: generated: every file in the workspace and its hash. Rebuilt by `index`, `seal` and `pack`.
- `index.json`: generated concordance (vector index). Not committed; rebuild it with `index`.
- `packs/`: reviewer packs. Not committed.
