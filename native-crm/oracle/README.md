# Oracle GAP read API draft

ControlWard can use a new, empty Oracle Autonomous Database as the authoritative source for market gaps. Select **Integration Center → Market gap source → Oracle Autonomous Database**, save the full HTTPS handler URL, then save its short-lived read bearer in **Settings → Oracle GAP bearer**. Verify reads the complete snapshot. Only **Import gaps** reconciles signals. No service URL or token issuer is configured by this draft.

New and existing workspaces default to Supabase. Its PostgREST endpoint, key slot, verification and keyset pagination remain available when switching back. Both providers use the existing `gap:<cluster id>` identity. Moving a logical cluster between providers requires carrying over its original ID. Importing a complete empty Oracle snapshot retires all currently active market-gap signals. Local IDs, owners, routing status and next actions survive retirement and reactivation.

## Existing behavior and Oracle projection

The [Supabase migration](../supabase/migrations/20260927000000_gap_analysis.sql) defines clusters and one optional score row per cluster. The [PostgREST reader](../Sources/FollowUpOSNative/Integrations.swift) requests active clusters and embedded scores in ID order. The [import transaction](../Sources/FollowUpOSNative/AppStore.swift) applies updates and retires absent IDs only after the read returns. The [existing GAP tests](../Tests/GapAnalysisTests.swift) cover that lifecycle, pagination and failed local saves.

The existing [schema preflight](../../docs/gap-schema-preflight.sql) also identifies a separate pipeline schema with queues and assessments. The [Oracle schema](01_gap_schema.sql) implements the two-table connector projection. `GAP_CLUSTERS` owns the stable numeric ID, market, category, label, summary, active/retired status and creation time. `GAP_SCORES.CLUSTER_ID` is both a primary key and a foreign key. The seven nullable scores range from zero to one. Creation time stays in the database. The [ORDS module](02_gap_ords.sql) exposes one GET media handler and registers it as `NOT_PUBLISHED`. These scripts target fresh, dedicated schemas.

## Wire contract `controlward.gaps.v1`

The operator supplies the exact handler URL for the selected service and schema alias. The client sends `GET` with `Accept: application/json` and a bearer in the Authorization header. The first request has only `start_at=0`. For a continuation, the client adds the previous response's `snapshot` and sets `start_at` to the number of rows already validated. Every request uses the same HTTPS URL. The client constructs the query itself and declines redirects.

A successful response is HTTP 200 with media type `application/json` and a single JSON object. Each object has exactly the listed keys, including keys with null values. The following single-page response is synthetic.

```json
{
  "contract": "controlward.gaps.v1",
  "snapshot": "8123",
  "start_at": 0,
  "total": 1,
  "complete": true,
  "items": [{
    "id": "7",
    "status": "active",
    "market_key": "fixture",
    "cluster_label": "Synthetic gap",
    "category": null,
    "summary": null,
    "gap_scores": {
      "total_score": 0.82,
      "frequency_score": null,
      "intensity_score": 0.60,
      "breadth_score": null,
      "wtp_score": null,
      "workaround_score": null,
      "segment_score": 0.90
    }
  }]
}
```

| Field | v1 rule |
| --- | --- |
| `contract` | Exactly `controlward.gaps.v1`. |
| `snapshot` | The Oracle system change number (SCN) chosen for the first page. Positive canonical decimal string within signed 64-bit range. Identical on every page. |
| `start_at` | Nonnegative integer equal to the requested offset. Continuations advance by 100. |
| `total` | Exact count of active clusters at that SCN, fixed throughout the read. Maximum 100,000. |
| `items` | Exactly `min(100, total - start_at)` records. IDs increase in numeric order across the entire snapshot. Maximum response body is 4 MiB per page. |
| `complete` | JSON boolean. True exactly when `start_at + items.count == total`, including a full terminal page. |
| `id`, `status` | ID is a canonical decimal string from 1 through 9223372036854775807. Status is exactly `active`. |
| `market_key`, `cluster_label` | Nonblank strings, up to 256 and 512 characters respectively. |
| `category`, `summary` | Null or nonempty strings, up to 128 and 1,000 characters respectively. The native reader measures Unicode scalars. |
| `gap_scores` | Null if there is no score row. Otherwise an object containing all seven keys shown above. Each value is null or a finite JSON number from 0 through 1. |

For 101 rows, the first page has 100 items, offset 0 and `complete: false`. The second has one item, offset 100, the original SCN and total, and `complete: true`. The function counts active clusters and reads both clusters and scores using `AS OF SCN`. A lost Flashback snapshot or a missing page fails the read. A retry begins again at offset zero.

The configured route must serve one database and schema for the entire read. Its authorized result set must cover all active gaps for this workspace. An authorization denial must produce a failure status. A filtered count could otherwise retire gaps outside the reader's view.

An explicitly complete empty response has this shape.

```json
{"contract":"controlward.gaps.v1","snapshot":"8123","start_at":0,"total":0,"complete":true,"items":[]}
```

The client validates every record and checks cancellation and the current connection before reconciling. HTTP errors, redirects, partial content, malformed data and inconsistent page metadata discard the buffered rows. Normal failure diagnostics can record the HTTP status. They omit server bodies, authorization headers and record contents.

## Authentication and deployment prerequisites

1. Identify the intended empty database, its installed ORDS version and its dedicated non-ADMIN schemas. The draft names the data owner `CW_GAP_OWNER` and the ORDS parsing schema `CW_GAP_API`. Review the scripts before a separately authorized deployment. Give the owner the object-creation and Flashback capabilities it needs for its own two tables. Verify access to `DBMS_FLASHBACK.GET_SYSTEM_CHANGE_NUMBER` and adequate undo retention for a full read.
2. In a disposable environment, compile the schema and function as the owner. The API schema receives only execute access to the read function. Keep the base tables and function out of AutoREST and keep SQL execution endpoints inaccessible to the client. Register the ORDS module under the API schema. Confirm its GET handler returns the BLOB as raw JSON and binds `start_at`, `snapshot` and the ORDS-authenticated `:current_user`. A missing principal makes the function fail.
3. Choose the bearer issuer and authorization arrangement supported by that ORDS installation. Restrict the module privilege to the dedicated `controlward.gaps.read` role and map only the intended short-lived GAP access tokens to it. Verify audience/resource, expiry, read scope, role assignment and bearer-only access at the serving tier. The Mac treats the token as opaque. Acquisition and renewal are external to ControlWard. Save only the resulting access token in its endpoint-bound Keychain item. The app requires no database login, OAuth client secret or refresh token.
4. Once the privilege and issuer are configured, publish only to the authorized disposable test environment. Verify anonymously and with expired, wrong-audience and wrong-scope test credentials that the protected service denies access. Verify that the approved bearer can only read the intended resource and that shared caches cannot serve an authenticated page. Confirm an exact empty result, more than 100 synthetic rows, and a cluster and score change between page requests. Both pages must still reflect the original SCN. Force a stale SCN and a second-page authorization failure and confirm the client retains its existing signals.
5. Publish to the intended database and distribute the exact HTTPS handler URL only after those checks and deployment authorization. If ORDS cannot enforce the role, identify the bearer principal, or serve all pages at one SCN, keep the target module unpublished. The repository contains no evidence of a deployed route, issuer, audience, token lifetime or successful Oracle execution.

## Offline verification

From the checkout root, run `bin/test-native-app --gaps`. The focused suite uses in-memory secret stores, scripted HTTP responses and disposable workspace files under `build/gap-tests`. It exercises the existing Supabase reader, the [Oracle reader](../Sources/FollowUpOSNative/OracleGapClient.swift), provider changes, cancellation and reconciliation. Executing the Oracle SQL and verifying ORDS authentication are separate deployment checks.
