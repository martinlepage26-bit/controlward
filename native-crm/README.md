# ControlWard for macOS

This is the native, persistent macOS workspace for ControlWard, the PHAROS
relationship and operations system. It uses SwiftUI/AppKit, stores its JSON data in
an owner-only folder (see Data location), and opens without Docker or a localhost
server. Outreach uses Resend from `ml@pharos-ai.ca`, with an exact-message preview
and explicit confirmation before every send.

The workspace now includes separate Contacts, Companies, Opportunities, Tasks,
Notes, LeadGen Signals, Lantern bilingual audits, local automation rules, and an
activity register. Records can be related by UUID and edited from dedicated
native directory views. LeadGen JSON, flat Lantern CSV exports, and the canonical
Lantern XLSX workbook layout can be imported with source-file provenance, retaining
transcript-level language scores, taxonomy codes, and quoted notes. This is a local single-user workspace, not yet a
multi-user sync service or the full Twenty server platform.
Kairos can be connected as a read-only source: a user-triggered import copies
only lead-intent conversations into local leads, deduplicated by conversation id.
Use a KAIROS customer-account API key. The current service deliberately refuses operator
API keys on inbox/account routes; an operator's interactive browser session is not imported
into ControlWard. The inbox endpoint returns up to 200 prioritized conversations. The
Kairos API key is stored in macOS Keychain; Contextward never sends replies
or publishing actions back to Kairos.
Incoming KAIROS text and channel provenance are stored separately from requested
services, unsent drafts and sent-message history. The editor shows incoming text
read-only above the follow-up composer. Legacy mixed fields are repaired in the
editable copy and on re-import; cancelling the editor preserves the stored file.
Due follow-ups can also be scheduled as explicit native macOS notifications;
the app does not send outbound messages automatically.
The default Overview combines CRM, LeadGen, Lantern, Pharos findings, automation,
and sync-queue state in one command-center view.
The endpoint **Test** action performs an unauthenticated HTTP preflight.
**Verify** uses the configured connector key for its read-only check. Neither
action uploads the CRM snapshot; pushes require their own preview and confirmation.
Staged outbox packages include deterministic sync manifests with entity counts
and idempotency keys for downstream adapters.

Credential checks and reads have a30-second application-wait deadline. Access
needed retains the saved connection; handle any local macOS prompt before
retrying. A still-running OS lookup is not duplicated. Connection changes and
Stop are rechecked before pending read results are imported; PHAROS snapshot
changes require a fresh push preview. See [credential wait acceptance](../docs/credential-wait-acceptance-20261108.md)
for tested behavior and the distinction between a bounded waiter and live access.

The companion `pharos-api` directory contains the PHAROS-owned edge endpoint
contract for health checks and authenticated exchange intake. The Worker is
deployed to the configured Cloudflare account with D1 receipt persistence;
provider credentials remain outside the native workspace.

See [native Twenty acceptance](../docs/twenty-native-acceptance-20261107.md) for conversion identity, interrupted-push recovery and the disposable test contract.

## Build and test

Market gap imports default to Supabase. The opt-in Oracle Autonomous Database adapter, unpublished ORDS handler, wire contract and offline test command are documented in the [Oracle GAP integration draft](oracle/README.md).

For agent-assisted prospect discovery, describe the target to an agent with public
web search. The agent uses `bin/controlward-research` to pass names and business
URLs directly to the open app; ControlWard researches its own contact details and
AI-use evidence, retains unknowns, and saves only eligible unsent 99 CAD Quick Scan
drafts in Pipeline. No manual URL paste is required. See the bundled
[agent workflow](Sources/FollowUpOSNative/Resources/Agent/README.md).
The desktop app still depends on that external agent for general web discovery.
It does not include an independent general search provider. The native Resend
sending path is documented in [reviewed Resend outreach](../docs/resend-outreach.md);
background research never sends outreach.

```bash
./bin/test-native-app
CONTEXTWARD_SIGN_IDENTITY=- ./bin/build-native-app
# Optional: real native connector against an official disposable Twenty instance on127.0.0.1:8882
./bin/test-connected-twenty /private/path/disposable-twenty.key
# Optional: actual migrated GAP database and PostgREST, with pinned Docker images.
# See docs/gap-connected-acceptance-20261107.md for source/runtime prerequisites.
CONTROLWARD_GAP_SOURCE=/absolute/path/to/clean/GAP ./bin/test-connected-gaps
```

The locally signed bundle is created at:

```text
native-crm/dist/ControlWard.app
```

The build output remains in this workspace. A separately authorized installation
can replace the existing app with a rollback copy; the [release receipt](https://pharos-ai.ca/artifacts/controlward/automatic-prospect-research) records the installed version and its verification. `bin/build-native-app` uses the installed Developer ID
Application identity when available and otherwise falls back to an ad-hoc local
signature. Both paths enable the hardened runtime and App Sandbox
(`Resources/Contextward.entitlements`: sandbox, user-selected read-write files,
and outbound network access). An explicit `CONTEXTWARD_SIGN_IDENTITY=-` build signs locally without inspecting
Keychain identities. Notarization is a separate distribution step and is not
claimed here.

Create a versioned, checksum-bearing ZIP without modifying workspace data:

```bash
CONTEXTWARD_SIGN_IDENTITY=- ./bin/package-native-app
```

Release artifacts are written below `native-crm/release/`, which is excluded
from Git. The packaging command re-runs the complete native test/build/signature
gate before producing the archive and SHA-256 file.

## Live mail intake

Integrations → **Mail accounts** pulls message metadata into Email → Local review inbox.

- Sign-ins (Google OAuth in the system browser, PKCE, scopes `gmail.modify` and `gmail.compose`, no client secret, no permanent-delete scope):
  `martinlepage.ai@gmail.com` and `ml@infrafabric.io` (Google Workspace).
- Aliases, no sign-in: `martinlepage26@me.com` and `ml@pharos-ai.ca` forward into
  `martinlepage.ai@gmail.com`. Messages are labelled with the alias as `account_id`
  when `Delivered-To`/`X-Forwarded-To`, then `To`/`Cc`, name it.
- Refresh fields: subject, sender, recipient, received_at, provider, account_id, Gmail link.
  Refresh requests use `format=metadata` and do not store bodies or snippets.
  Opening a message in Email fetches the full body through the mailbox connector.
  The body is shown in the app and is not written into the workspace. Remote images
  in HTML are stripped before display. Reply, reply all, forward, draft edit, Trash,
  archive, and mark read/unread call the Gmail connector. Sending and Trash ask for
  confirmation first. Trash uses `messages.trash` and does not erase the message.
  Known lead associations, exact sender matches and lead recipients require the
  reviewed Resend lead-editor route, so those mailbox send actions are refused
  before HTTP. Ordinary personal correspondence and non-send actions retain the
  Gmail connector. A connector that cannot perform an action disables that button
  and says why.
  An expired or existing read-only sign-in can use **Reconnect** directly. Cancelled, failed or wrong-account sign-ins keep the previous token. Signing into Chrome or another Gmail app does not connect this native inbox.
- Last 14 days, up to 100 messages per account per refresh; manual **Refresh** and every
  10 minutes while the app is open. Dedupe by `source_id` (`gmail:<id>`); review state,
  contact/company links and tasks are kept on refresh.
- Refresh tokens only, in the login Keychain: service `com.pharos.contextward.mail.<email>`,
  account `oauth`. Access tokens stay in memory. **Disconnect** deletes the item.
- One-time setup: create a Google Cloud OAuth client of type **iOS** with bundle ID
  `com.pharos.contextward` (its reverse-DNS scheme is the redirect), enable the Gmail API,
  set the consent screen to External/Testing with both Google addresses as test users,
  The shipped default client ID is `522514188059-qe7qirvdks6ott29v2e8r9ni4tno30k1.apps.googleusercontent.com`
  (redirect `com.googleusercontent.apps.522514188059-qe7qirvdks6ott29v2e8r9ni4tno30k1:/oauth2redirect`);
  a different ID can be saved in Mail accounts. Then choose **Connect**.
  In Testing mode Google expires refresh tokens after 7 days; publish the app (or use an
  Internal Workspace app for infrafabric.io) to avoid weekly reconnects.

Tests: `bin/test-native-app` (Mail intake suite). `CONTEXTWARD_KEYCHAIN_TESTS=1` adds a real
Keychain round trip under a test service prefix.

## Data location

The app stores `workspace.json` in `Application Support/Contextward/`. Because
the app is sandboxed, macOS resolves that inside its container:

```text
~/Library/Containers/com.pharos.contextward/Data/Library/Application Support/Contextward/
```

The folder is mode 700 and every file in it (workspace, reset backups, sync
outbox) is mode 600. Outbox packages are deleted once synced or discarded.
`Reset all data` writes `workspace-backup-<timestamp>.json` there first.
`FOLLOWUPOS_DATA_DIR` overrides the folder in Debug builds only.

### Migrating from `native-crm/data/workspace.json`

Earlier builds kept data in `native-crm/data/`. Migrate it once, either way:

- `./bin/migrate-native-data` after opening and quitting the app once (so the
  container exists), or
- Settings, then `Import legacy workspace.json…`, and select the old file.

Both copy the file, verify the copy by SHA-256, set the original to mode 600,
and keep it as a backup. Neither overwrites an existing workspace or deletes
the original.

## Import limits

Every import (CSV, XLSX, LeadGen JSON, exchange JSON) is capped at 20 MB and
10,000 records; an XLSX entry may inflate to at most 50 MB. XLSX files are read
in-process (no `unzip` subprocess). CSV headers must match exact names or known
alternatives. LeadGen JSON must match the `leadgen.event.v1` schema; events
without `schema_version` are treated as v1.

CSV text accepts UTF-8, UTF-16 and Windows-1252, including the defined extended
letters and punctuation. Undefined Windows-1252 bytes and likely mixed/corrupt
UTF-8 are rejected. Legacy encodings can share valid byte sequences; export Mac
Roman or other legacy files as CSV UTF-8 to avoid ambiguous character decoding.

## Unified desktop

See [ControlWard workflows](../docs/controlward.md) for Projects, Email Aggregator,
mail metadata imports, cross-section links, reviewed capture and backup/restore.
The release bundles Project Control resources from a pinned commit;
`./bin/vendor-project-control --check` verifies every allowed file hash.
`./bin/test-workspace-modules` exercises real WebKit rendering and isolation.
