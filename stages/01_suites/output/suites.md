# Suite run — 2026-12-26T12:35:34Z

- Source: `ff29bd42d1e3b687905564a9fbd72b57c87316b5` on `feat/emerauld-living-archive`
- Working tree: clean
- Not run here (CI or explicit release checks): `yarn test` against a Twenty instance, `yarn check:worker`, `bin/test-connected-*`, `swift build -c release`.

| Suite | Command | Exit | Time |
|---|---|---|---|
| lint | `yarn lint` | 0 | 0s |
| typecheck | `yarn typecheck` | 0 | 0s |
| unit | `yarn test:unit` | 0 | 1s |
| worker | `yarn test:worker` | 0 | 0s |
| native | `./bin/test-native-app` | 0 | 58s |
| runner | `./bin/test-run-acceptance-suites` | 0 | 0s |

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
Finished in 13ms on 37 files with 1 rules using 10 threads.
```

### typecheck

```

```

### unit

```

 RUN  v4.1.11 /Users/pharos_ai/Developer/controlward


 Test Files  1 passed (1)
      Tests  1 passed (1)
   Start at  07:35:35
   Duration  72ms (transform 9ms, setup 0ms, import 13ms, tests 1ms, environment 0ms)
```

### worker

```

 RUN  v4.1.11 /Users/pharos_ai/Developer/controlward/pharos-api

(node:26011) ExperimentalWarning: SQLite is an experimental feature and might change at any time
(Use `node --trace-warnings ...` to show where the warning was created)
(node:26010) ExperimentalWarning: SQLite is an experimental feature and might change at any time
(Use `node --trace-warnings ...` to show where the warning was created)
(node:26009) ExperimentalWarning: SQLite is an experimental feature and might change at any time
(Use `node --trace-warnings ...` to show where the warning was created)

 Test Files  3 passed (3)
      Tests  60 passed (60)
   Start at  07:35:35
   Duration  139ms (transform 88ms, setup 0ms, import 126ms, tests 79ms, environment 0ms)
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
Ran 6 tests in 0.005s

OK
```

### runner

```
Runner tests: 10/10 passed
```

