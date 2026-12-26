# 01_suites - run the offline test suites

One job: run the suites CI runs without network, Docker or credentials, on the current working tree, and record the result.

## Inputs
- Working (this run): `../../src/`, `../../pharos-api/src/`, `../../native-crm/Sources/`, `../../native-crm/Tests/`, `../../native-crm/Package.swift`, `../../bin/`, `../../package.json`, `../../yarn.lock`
- Reference (every run): `../../.github/workflows/ci.yml` (the suites this stage mirrors)

Do NOT load: the working inputs into an agent's context. The script reads them; they are listed so a seal hashes exactly the source the suites passed on. That is why this contract is over the ~8,000-token budget: the break is deliberate and only the runner pays it.

## Process
1. Run `bin/run-acceptance-suites` from the repository root. It runs `yarn lint`, `yarn typecheck`, `yarn test:unit`, `yarn test:worker` and `./bin/test-native-app`, then writes both outputs.
2. Do not edit either output by hand. To change what runs, edit the script and rerun.

## Outputs
- `suites.md` -> `output/` (source commit, uncommitted changes, each suite's command, exit code, time and log tail)

## Check
The script: `output/check.md`, first line `pass` when every suite exits 0, otherwise `fail: <suites>`. On `pass`, seal: `python3 -I ~/.claude/skills/tabularium/scripts/tabularium.py seal stages/01_suites`. Any later change to a working input shows as drift in `verify`: rerun and reseal before stage 02 reads this.
