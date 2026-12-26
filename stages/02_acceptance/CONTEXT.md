# 02_acceptance - accept a build in the app

One job: check a packaged build in the real app with synthetic data and write the acceptance record Martin signs off.

## Inputs
- Working (this run): `../01_suites/output/suites.md` (its verdict is recorded in the stage 01 seal)
- Reference (every run): `../../PRODUCT.md`
- Example (optional): `../../docs/record-actions-acceptance-20261107.md`

Do NOT load: the other dated records in `../../docs/`, the whole completion ledger, or anything in `../../_archive/`. Search them instead (Retrieval below): `tabularium.py search "<question>" --stage stages/02_acceptance`.

## Retrieval
- `../../docs/`
- `../../PRODUCT.md`

## Process
1. Run `python3 -I ~/.claude/skills/tabularium/scripts/tabularium.py verify --stage stages/02_acceptance`. If it is red, or stage 01's `check.md` is not `pass`, stop and say which.
2. Build and package the source stage 01 tested, in a normal shell: `bin/package-native-app`. It runs `bin/build-native-app` (tests, release build, build stamp, signing), then zips to `native-crm/release/` with a `.sha256` and re-verifies the extracted app. The stamp must say `dirty=false`, so build from a committed, clean tree: `git status --porcelain --untracked-files=all` prints nothing, and this run's record does not exist yet. Create it only after the build finishes; a rebuild needs the record moved out first. A rebuild overwrites the archive, so update the record's SHA-256.
3. Copy `../../_templates/acceptance-record.md` to `output/<YYYYMMDD>-<topic>.md` and fill it: reviewed build, what was actually done in the app, scope.
4. Synthetic data in an isolated review workspace only: no owner mailbox, connector, outreach or production change.
5. Record what happened, including failures. Claim nothing that was not run.

## Outputs
- `<YYYYMMDD>-<topic>.md` -> `output/` (one record per accepted build; earlier records stay)

## Check
Martin reads the newest record and writes the first line of `output/check.md`: `pass` or `fail: <why>`. An agent never writes this verdict. On `pass`, seal: `python3 -I ~/.claude/skills/tabularium/scripts/tabularium.py seal stages/02_acceptance`.
