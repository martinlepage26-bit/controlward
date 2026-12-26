# Suite run — 2026-12-26T01:39:59Z

- Source: `ebccfec9ba0023a2cb2bd7be773ca78512e8331a` on `feat/emerauld-living-archive`
- Working tree: uncommitted changes to tracked files (the run tested these, not HEAD alone):

```
 M AGENTS.md
 M CLAUDE.md
R  ACCEPTANCE-TEST-PLAN-20261014.md -> _archive/2026-10-14-contextward-remediation/ACCEPTANCE-TEST-PLAN-20261014.md
R  BUILD-AND-TEST.sh -> _archive/2026-10-14-contextward-remediation/BUILD-AND-TEST.sh
R  COMPLETION-CHECKLIST.md -> _archive/2026-10-14-contextward-remediation/COMPLETION-CHECKLIST.md
R  DELIVERY-STATUS-20261014.md -> _archive/2026-10-14-contextward-remediation/DELIVERY-STATUS-20261014.md
R  FINAL-REPORT-20261014.md -> _archive/2026-10-14-contextward-remediation/FINAL-REPORT-20261014.md
R  FINAL-STATUS.md -> _archive/2026-10-14-contextward-remediation/FINAL-STATUS.md
R  GAP-AUDIT-20261014.md -> _archive/2026-10-14-contextward-remediation/GAP-AUDIT-20261014.md
R  GITHUB-ACTIONS-BUILD.md -> _archive/2026-10-14-contextward-remediation/GITHUB-ACTIONS-BUILD.md
R  HANDOFF-BLOCKER.md -> _archive/2026-10-14-contextward-remediation/HANDOFF-BLOCKER.md
R  REMEDIATION-CHANGES-20261014.md -> _archive/2026-10-14-contextward-remediation/REMEDIATION-CHANGES-20261014.md
R  VERIFICATION-REPORT.md -> _archive/2026-10-14-contextward-remediation/VERIFICATION-REPORT.md
R  WORK-COMPLETE-DELIVERABLE-INCOMPLETE.md -> _archive/2026-10-14-contextward-remediation/WORK-COMPLETE-DELIVERABLE-INCOMPLETE.md
 M bin/test-native-app
 M bin/test-workspace-modules
 M docs/promise-status-20261105.md
 M native-crm/README.md
 M native-crm/Sources/FollowUpOSNative/AppStore.swift
 M native-crm/Sources/FollowUpOSNative/ControlWardStore.swift
 M native-crm/Sources/FollowUpOSNative/IntegrationCenterView.swift
 M native-crm/Sources/FollowUpOSNative/Integrations.swift
 M native-crm/Sources/FollowUpOSNative/Models.swift
 M native-crm/Sources/FollowUpOSNative/SettingsView.swift
 M native-crm/Tests/NativeSmokeTests.swift
```
- Not run here (CI or explicit release checks): `yarn test` against a Twenty instance, `yarn check:worker`, `bin/test-connected-*`, `swift build -c release`.

| Suite | Command | Exit | Time |
|---|---|---|---|
| lint | `yarn lint` | 0 | 0s |
| typecheck | `yarn typecheck` | 0 | 0s |
| unit | `yarn test:unit` | 0 | 0s |
| worker | `yarn test:worker` | 0 | 1s |
| native | `./bin/test-native-app` | 0 | 56s |

## Last 15 lines of each log

### lint

```
     `----
  help: Consider removing this declaration.

  ! eslint(no-unused-vars): Variable '_a' is declared but never used.
     ,-[mcp/src/host/mcpPool.ts:114:52]
 113 |         // Strip JSON-schema boilerplate so tool definitions stay compact inside local num_ctx budgets.
 114 |         const { $schema: _s, additionalProperties: _a, ...compactSchema } = t.inputSchema;
     :                                                    ^|
     :                                                     `-- '_a' is declared here
 115 |         return {
     `----
  help: Consider removing this declaration.

Found 2 warnings and 0 errors.
Finished in 16ms on 37 files with 1 rules using 10 threads.
```

### typecheck

```

```

### unit

```

 RUN  v4.1.11 /Users/pharos_ai/Developer/controlward


 Test Files  1 passed (1)
      Tests  1 passed (1)
   Start at  20:39:59
   Duration  71ms (transform 9ms, setup 0ms, import 13ms, tests 1ms, environment 0ms)
```

### worker

```

 RUN  v4.1.11 /Users/pharos_ai/Developer/controlward/pharos-api

(node:13321) ExperimentalWarning: SQLite is an experimental feature and might change at any time
(Use `node --trace-warnings ...` to show where the warning was created)
(node:13320) ExperimentalWarning: SQLite is an experimental feature and might change at any time
(Use `node --trace-warnings ...` to show where the warning was created)
(node:13319) ExperimentalWarning: SQLite is an experimental feature and might change at any time
(Use `node --trace-warnings ...` to show where the warning was created)

 Test Files  3 passed (3)
      Tests  60 passed (60)
   Start at  20:40:00
   Duration  140ms (transform 89ms, setup 0ms, import 128ms, tests 72ms, environment 0ms)
```

### native

```
PASS  Stamp: clean tree
PASS  Stamp: tracked edit flagged dirty, restamp idempotent
PASS  Stamp: untracked .swift file flagged dirty
PASS  Stamp: clean again after removing it
PASS  Stamp: shallow clone refused
PASS  Stamp: shallow clone message says to fetch full history
PASS  Stamp: shallow refusal leaves plist unstamped
PASS  Stamp: unknown base commit refused
PASS  Stamp: source Info.plist unchanged
Build stamp tests: 11/11 passed
......
----------------------------------------------------------------------
Ran 6 tests in 0.004s

OK
```

