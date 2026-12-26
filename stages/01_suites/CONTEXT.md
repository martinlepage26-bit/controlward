# 01_suites - run the offline test suites

One job: run the suites CI runs without network, Docker or credentials, on the current working tree, and record the result.

## Inputs
- Working (this run): `../../src/`, `../../pharos-api/src/`, `../../native-crm/Sources/`, `../../native-crm/Tests/`, `../../native-crm/Package.swift`, `../../bin/`, `../../package.json`, `../../yarn.lock`
- Reference (every run): `../../.github/workflows/ci.yml` (the suites this stage mirrors)

Do NOT load: the working inputs into an agent's context. The script reads them; they are listed so a seal hashes exactly the source the suites passed on. That is why this contract is over the ~8,000-token budget: the break is deliberate and only the runner pays it.

## Process
1. Run `bin/run-acceptance-suites` from the repository root, in a normal shell. It runs `yarn lint`, `yarn typecheck`, `yarn test:unit`, `yarn test:worker`, `./bin/test-native-app` and `./bin/test-run-acceptance-suites` (the runner's own test), then writes both outputs.
2. An agent sandbox that cannot write the macOS per-user temp folder (`/var/folders/…/T/`) fails the native suite with Cocoa error 513 on every Resend test. That is the sandbox, not the code: hand the command to Martin.
3. Do not edit either output by hand. To change what runs, edit the script and rerun.

## Outputs
- `suites.md` -> `output/` (source commit, uncommitted changes, each suite's command, exit code, time and log tail)

## Check
The script: `output/check.md`, first line `pass` when every suite exits 0, otherwise `fail: <suites>`. On `pass` the script seals the stage itself when Tabularium is installed (`~/.claude/skills/tabularium/scripts/tabularium.py`; set `TABULARIUM` to point elsewhere); seals are local and unsigned. Any later change to a working input shows as drift in `verify`: rerun before stage 02 reads this, and commit `output/` with `_tabularium/ledger.jsonl`.
