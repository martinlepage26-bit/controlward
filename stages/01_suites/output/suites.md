# Suite run — 2026-12-26T10:10:50Z

- Source: `54a21422355c57d824fdad54ece3906fdf36adea` on `feat/emerauld-living-archive`
- Working tree: clean
- Not run here (CI or explicit release checks): `yarn test` against a Twenty instance, `yarn check:worker`, `bin/test-connected-*`, `swift build -c release`.

| Suite | Command | Exit | Time |
|---|---|---|---|
| lint | `yarn lint` | 0 | 1s |
| typecheck | `yarn typecheck` | 0 | 0s |
| unit | `yarn test:unit` | 0 | 0s |
| worker | `yarn test:worker` | 0 | 1s |
| native | `./bin/test-native-app` | 0 | 56s |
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
Finished in 15ms on 37 files with 1 rules using 10 threads.
```

### typecheck

```

```

### unit

```

 RUN  v4.1.11 /Users/pharos_ai/Developer/controlward


 Test Files  1 passed (1)
      Tests  1 passed (1)
   Start at  05:10:51
   Duration  77ms (transform 10ms, setup 0ms, import 15ms, tests 1ms, environment 0ms)
```

### worker

```

 RUN  v4.1.11 /Users/pharos_ai/Developer/controlward/pharos-api

(node:5012) ExperimentalWarning: SQLite is an experimental feature and might change at any time
(Use `node --trace-warnings ...` to show where the warning was created)
(node:5013) ExperimentalWarning: SQLite is an experimental feature and might change at any time
(Use `node --trace-warnings ...` to show where the warning was created)
(node:5011) ExperimentalWarning: SQLite is an experimental feature and might change at any time
(Use `node --trace-warnings ...` to show where the warning was created)

 Test Files  3 passed (3)
      Tests  60 passed (60)
   Start at  05:10:52
   Duration  146ms (transform 102ms, setup 0ms, import 128ms, tests 80ms, environment 0ms)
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
Ran 6 tests in 0.008s

OK
```

### runner

```
Runner tests: 10/10 passed
```

