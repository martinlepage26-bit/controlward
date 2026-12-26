# ControlWard MCP Architecture

## What ControlWard promises

ControlWard is a **native macOS CRM and operations desktop** that unifies:

- **Contact/company/opportunity/task/note management** (local, single-user)
- **Email aggregation** across `martinlepage.ai@gmail.com`, `ml@infrafabric.io`, plus aliases `martinlepage26@me.com` and `ml@pharos-ai.ca`
- **Lead pipeline** — signals, scoring, intake, and follow-up
- **Project Control integration** — project tracking, intake items, feed
- **GAP Analysis** — read-only research signals and cluster imports
- **KAIROS** — read-only lead-intent conversation imports
- **Activity/operations/security/automation** workflows
- An edge backend at `pharos-contextward-api` on Cloudflare Workers + D1

Right now, every integration is wired point-to-point inside Swift or through manual import. **MCP turns ControlWard from a closed desktop app into a connectable nervous system** where any agent — Antigravity, Claude, Codex, Hermes — can read, act on, and orchestrate ControlWard's data and the systems it touches.

---

## The MCP map

```mermaid
flowchart LR
    subgraph agents["Agent Layer"]
        AGY["Antigravity"]
        CC["Claude Code"]
        CDX["Codex"]
        HRM["Hermes"]
    end

    subgraph mcp["MCP Servers"]
        CW["controlward"]
        PC["project-control"]
        MAIL["mail-aggregator"]
        EMR["emerauld"]
        GAP["gap-analysis"]
        KAI["kairos"]
        RSND["resend"]
        LG["leadgen"]
        FS["local-files"]
    end

    subgraph backends["Backends & Data"]
        CW_API["pharos-contextward-api\n(Workers + D1)"]
        PC_API["project-control\n(Workers + D1)"]
        GMAIL["Gmail API"]
        IMAP["iCloud / CF forwards"]
        EMR_VAULT["EMERAULD vault\n(local markdown)"]
        GAP_DB["GAP pipeline\n(Supabase/PGlite)"]
        KAI_API["KAIROS API\n(Workers + D1)"]
        RSND_API["Resend API"]
        LG_SRC["LeadGen OS\n(CT920)"]
        DISK["Local workspace.json\n+ native-crm/"]
    end

    agents --> mcp
    CW --> CW_API
    CW --> DISK
    PC --> PC_API
    MAIL --> GMAIL
    MAIL --> IMAP
    MAIL --> RSND_API
    EMR --> EMR_VAULT
    GAP --> GAP_DB
    KAI --> KAI_API
    RSND --> RSND_API
    LG --> LG_SRC
    FS --> DISK
```

---

## MCP server inventory

### 1. `controlward` — the hub

> [!IMPORTANT]
> This is the central MCP server. It speaks to the edge API and optionally reads/writes the local workspace.

| Tool | What it does |
|---|---|
| `cw_health` | Hit `/v1/health`, return environment and storage status |
| `cw_auth_check` | Verify the Contextward API key is valid |
| `cw_exchange_push` | Push a `contextward.exchange.v1` packet to the edge |
| `cw_leads_list` | Pull unacked leads from `/v1/leads` with cursor pagination |
| `cw_leads_ack` | Ack pulled leads by `source_id` + `seq` |
| `cw_leads_push` | Push new inbound-form leads via `/v1/leads/push` (LeadGen key) |
| `cw_intake_submit` | Submit a lead via `/v1/intake` (public or keyed) |
| `cw_intake_list` | List recent intake rows |
| `cw_workspace_read` | Read the local `workspace.json` — contacts, companies, opps, tasks, notes, pipeline |
| `cw_workspace_search` | Search across all local record types |
| `cw_activity_log` | Read the local activity register |

**Backend:** `pharos-contextward-api.ml-c38.workers.dev` + local sandbox container.
**Auth:** `PHAROS_API_KEY` for Contextward routes, `LEADGEN_PUSH_KEY` for lead push, `INTAKE_KEY` for server intake.

---

### 2. `project-control` — project authority

| Tool | What it does |
|---|---|
| `pc_projects_list` | List all projects with status, workspace, ownership |
| `pc_project_get` | Get a single project by ID |
| `pc_intake_list` | List intake items (inbox) |
| `pc_intake_create` | Create an intake item (what CW capture does today) |
| `pc_feed_post` | Post to the project feed (uses `PC_FEED_TOKEN`) |
| `pc_project_search` | Search projects by title, status, tag |

**Backend:** `project-control` Worker on D1 (`959e5bdb-...`).
**Auth:** Project Control API key / feed token.

> [!TIP]
> This replaces the manual "Connect a register in Projects → Sync" workflow. An agent can now say *"create an intake item in the ContextWard project from this email thread"* and it happens.

---

### 3. `mail-aggregator` — unified email

| Tool | What it does |
|---|---|
| `mail_accounts` | List connected mail accounts and their status |
| `mail_refresh` | Trigger a metadata refresh for one or all accounts |
| `mail_search` | Search messages by sender, subject, date range, account |
| `mail_read` | Fetch the full body of a message via Gmail connector |
| `mail_reply` | **Stage** a reply (saves Gmail draft + returns `action_id` & preview) |
| `mail_forward` | **Stage** a forward (saves Gmail draft + returns `action_id` & preview) |
| `mail_draft` | Create or edit a Gmail draft (non-sending) |
| `mail_send` | **Stage** a composed message (saves Gmail draft + returns `action_id` & preview) |
| `mail_archive` | **Stage** an archive action (returns `action_id` & preview) |
| `mail_trash` | **Stage** a trash action (returns `action_id` & preview) |
| `mail_label` | Apply/remove Gmail labels |
| `mail_commit` | **Execute** one staged `action_id` (requires explicit user approval at harness level) |
| `mail_cancel` | Discard a staged `action_id` (and delete its staged draft if desired) |

**Backend:** Gmail API via OAuth tokens (stored in macOS Keychain under `com.pharos.contextward.mail.*`).
**Accounts:** `martinlepage.ai@gmail.com`, `ml@infrafabric.io`, plus alias routing for `martinlepage26@me.com` and `ml@pharos-ai.ca`.

> [!WARNING]
> Outbound and destructive actions (`reply`, `forward`, `send`, `trash`, `archive`) are **stage-only**. Only `mail_commit` can execute them, and every agent runtime marks `mail_commit` as **always-ask** so an agent cannot silently auto-confirm. This matches ControlWard's "Sends and Trash wait for confirmation" contract.

---

### 4. `emerauld` — second brain

| Tool | What it does |
|---|---|
| `vault_search` | Semantic search across wiki notes (uses `scripts/vsearch.py`) |
| `vault_grep` | Exact-match search with `rg` |
| `vault_read` | Read a specific note by path |
| `vault_graph` | Query the graph store — nodes, edges, hubs, clusters |
| `vault_session_state` | Read `session-state.md` for continuity |
| `vault_memory` | Read `memory.md` for business context |
| `vault_daily` | Read daily logs for a date range |
| `vault_wiki_list` | List all wiki notes with frontmatter |
| `vault_write` | Create or update a vault note — **always logs to `_AUDIT/mcp-writes.jsonl`** |
| `vault_append` | Append to a vault note — **always logs to `_AUDIT/mcp-writes.jsonl`** |
| `vault_audit_log` | Read recent entries from `_AUDIT/mcp-writes.jsonl` |

**Backend:** Local filesystem at `/Users/pharos_ai/Documents/EMERAULD/`.
**Auditable writes:** Approved. Every write routes through `audit.ts` and appends an immutable record (timestamp, agent/session, action, target, source, diff) to `_AUDIT/mcp-writes.jsonl`. No raw filesystem write tool exists in this server.

> [!NOTE]
> This turns every agent session into an EMERAULD-aware session. When ControlWard finds a lead, the agent can instantly cross-reference against vault knowledge — *"what do we know about this company from past research?"*

---

### 5. `gap-analysis` — research signals

| Tool | What it does |
|---|---|
| `gap_clusters_list` | List active GAP clusters with scores |
| `gap_cluster_get` | Get a specific cluster with its extraction items |
| `gap_scores_search` | Search scored items by keyword or threshold |
| `gap_pipeline_status` | Check the pipeline state (embeddings, assessments, claims) |

**Backend:** GAP pipeline DB (PGlite in tests; Supabase in production when connected).
**Source:** `martinlepage26-bit/GAP` repo, read-only import into CW.

---

### 6. `kairos` — lead conversations

| Tool | What it does |
|---|---|
| `kairos_leads_list` | List conversations classified as leads |
| `kairos_conversation_get` | Get a conversation with messages and classification |
| `kairos_accounts_list` | List connected social/messaging accounts |
| `kairos_metrics` | Get engagement and conversion metrics |
| `kairos_calendar` | Read the content calendar |

**Backend:** KAIROS Workers API (`D1 + R2 + KV`).
**Auth:** KAIROS API key (stored in macOS Keychain).

---

### 7. `resend` — transactional email

| Tool | What it does |
|---|---|
| `resend_send` | Send a transactional email (confirmation required) |
| `resend_template_send` | Send using a pre-built template |
| `resend_emails_list` | List sent emails with delivery status |
| `resend_domains` | List verified sending domains |
| `resend_contacts` | Manage contact lists / audiences |

**Backend:** Resend API (`api.resend.com`).
**Auth:** Resend API key.
**Domains:** Likely `pharos-ai.ca`, `infrafabric.io`, others.

> [!TIP]
> Resend handles what Gmail can't: branded transactional emails, sequences, delivery tracking. Use it for outbound nurture and system notifications, not for personal replies (that's `mail-aggregator`).

---

### 8. `leadgen` — lead generation OS

| Tool | What it does |
|---|---|
| `leadgen_events_list` | List recent lead events |
| `leadgen_push` | Push qualified leads to the CW edge API |
| `leadgen_retract` | Retract leads (consent withdrawn, disqualified) |
| `leadgen_sources` | List active lead sources and form endpoints |

**Backend:** LeadGen OS on CT920, pushing to `pharos-contextward-api`.
**Auth:** `LEADGEN_PUSH_KEY`.

---

### 9. `local-files` — workspace read/write

| Tool | What it does |
|---|---|
| `fs_read` | Read a file from the CW workspace |
| `fs_write` | Write to a local file (native-crm data, exports, drafts) |
| `fs_list` | List files in a directory |
| `fs_search` | Search file contents |

**Backend:** Local filesystem, scoped to `~/Developer/cw-main/` and the sandbox container.

---

## What this enables — the agent workflows

### "Find me leads"
```
Agent → gap-analysis.gap_clusters_list (research signals)
     → kairos.kairos_leads_list (conversation leads)
     → controlward.cw_leads_list (edge inbox)
     → emerauld.vault_search("competitor X") (context)
     → project-control.pc_intake_create (file the best ones)
```

### "Draft a reply to that email from Camille"
```
Agent → mail-aggregator.mail_search(sender:"camille@...")
     → mail-aggregator.mail_read(message_id)
     → emerauld.vault_search("Camille" + company) (context)
     → mail-aggregator.mail_reply(...)       # stages draft, returns action_id + preview
     → [Martin approves prompt in client UI]
     → mail-aggregator.mail_commit(action_id) # executes send
```

### "Send a follow-up sequence to new intake leads"
```
Agent → controlward.cw_intake_list
     → resend.resend_template_send (each lead, branded email)
     → controlward.cw_activity_log (record the action)
```

### "What's the status of all projects with open tasks?"
```
Agent → project-control.pc_projects_list(status:"active")
     → controlward.cw_workspace_search(type:"task", status:"open")
     → emerauld.vault_search (any related notes)
```

### "Automate: when a KAIROS conversation becomes a lead, create an intake item"
```
Scheduled agent → kairos.kairos_leads_list(since:last_check)
               → controlward.cw_intake_submit (each new lead)
               → project-control.pc_intake_create (route by interest)
```

---

## Implementation priority

| Phase | MCP Server | Effort | Impact |
|---|---|---|---|
| **1** | `controlward` | Medium | Hub — everything depends on this |
| **1** | `project-control` | Medium | Closes the CW↔PC loop agents can traverse |
| **1** | `emerauld` | Low | Already has `vsearch.py` and `rg` — mostly wrapping |
| **2** | `mail-aggregator` | High | OAuth token handling, confirmation gates, multi-account |
| **2** | `gap-analysis` | Medium | DB adapter needed (PGlite vs Supabase) |
| **2** | `kairos` | Medium | API client + Keychain credential access |
| **3** | `resend` | Low | Simple REST wrapper |
| **3** | `leadgen` | Low | Thin proxy to existing push endpoint |
| **3** | `local-files` | Low | Scoped filesystem access |

> [!IMPORTANT]
> Phase 1 gives you the **triangle that matters**: ControlWard edge ↔ Project Control ↔ EMERAULD. Every agent becomes CRM-aware, project-aware, and knowledge-aware in one move.

---

## Decisions

### 1. Mail confirmations: Stage-Then-Commit hybrid (best of both)

Combines **low tool sprawl** (in-band) with **structural non-bypassability** (separate execution tool):

1. **All action tools are stage-only** (`mail_reply`, `mail_send`, `mail_forward`, `mail_trash`, `mail_archive` — and `resend_send` / `resend_template_send` in Phase 3). Calling one validates inputs, saves a real Gmail Draft when applicable, and returns `{status: "staged", action_id: "stg_...", expires_at: "...", preview: "..."}`. None of these tools can ever send or delete.
2. **One single execution tool: `mail_commit(action_id)`** (plus `mail_cancel(action_id)`). That adds **+1 tool total** instead of doubling every action tool.
3. **Harness-level lock:** Because execution is isolated to one tool name (`mail_commit`), every agent runtime (Claude Code, Antigravity, Codex, Hermes) can **auto-allow all read and stage tools** while pinning **`mail_commit` to "always ask user"**. Even a sloppy agent cannot silently auto-confirm its own draft.
4. **Server-side expiry & audit:** Staged actions expire after 5 minutes, execute at most once (idempotent), and log both stage and commit events to an append-only audit trail.

### 2. EMERAULD: auditable write access via changelog (Approved)

Agents can write to the vault, but every write passes through an **audit layer:**

| Field | Value |
|---|---|
| `timestamp` | ISO 8601 UTC |
| `agent` | Runtime + session ID (e.g. `antigravity/480e4211`) |
| `action` | `create`, `append`, `edit` |
| `target` | Note path relative to vault root |
| `source` | What triggered the write (user request, automation, MCP tool call) |
| `diff` | Before/after for edits, full content for creates |
| `user_requested` | Whether the user explicitly asked for this write |

The changelog lives at `EMERAULD/_AUDIT/mcp-writes.jsonl` — append-only JSONL. The `vault_write` and `vault_append` tools enforce this; there is no raw filesystem write path in the EMERAULD MCP server. The existing `_AUDIT` directory already exists for this purpose.

### 3. Server location & native local host: consolidated under `/Users/pharos_ai/Developer/controlward/`, 100% on-device Ollama (Approved & Built)

All ControlWard source, git branches, local snapshots (`.local-archive/`), and the MCP suite + native local Ollama host now live consolidated in **one folder**: `/Users/pharos_ai/Developer/controlward/`.

**No Claude, Antigravity, or Codex is required.** ControlWard itself acts as the native MCP Host via its loopback-only local orchestrator (`mcp/src/host/` on `127.0.0.1:41920`) talking directly to **Ollama** (**Qwen**, default `qwen3.8:27b` on `127.0.0.1:11434`, `num_ctx: 8192`) and wired straight into ControlWard's native SwiftUI **Local AI** sidebar tab (`LocalAssistant.swift` + `LocalAssistantView.swift`).

```
/Users/pharos_ai/Developer/controlward/
├── bin/
│   └── controlward-mcp-host        # One-command launcher for 127.0.0.1:41920
├── native-crm/
│   ├── Sources/FollowUpOSNative/
│   │   ├── LocalAssistant.swift    # Loopback-only Swift 6 client + store
│   │   └── LocalAssistantView.swift # Native Local AI tab (Qwen local via Ollama)
│   └── Tests/LocalAssistantTests.swift
├── mcp/
│   ├── README.md
│   ├── docs/controlward-mcp-architecture.md
│   ├── configs/                    # Optional external runtime snippets
│   ├── src/
│   │   ├── shared/                 # http.ts, paths.ts, staging.ts (Stage-Then-Commit)
│   │   ├── host/                   # Native Ollama MCP Host (ollama.ts, mcpPool.ts, orchestrator.ts, server.ts, cli.ts)
│   │   └── servers/
│   │       ├── controlward/        # Phase 1 — Built (12 tools)
│   │       ├── project-control/    # Phase 1 — Built (12 tools)
│   │       └── emerauld/           # Phase 1 — Built (11 tools, audited writes)
│   └── tests/
│       ├── phase1.test.ts
│       └── host.test.ts
└── .local-archive/                 # Gitignored historical snapshots & logs (zero data lost)
```

Credentials stay in macOS Keychain or environment variables — never in source or config files. All local AI traffic is strictly loopback-enforced (`127.0.0.1` / `localhost` / `::1`).

---

## Status & next steps

1. **[Done]** Consolidated all 15 sibling CW folders & worktrees into `/Users/pharos_ai/Developer/controlward/` with zero data loss and all existing tests green
2. **[Done]** Phase 1 MCP servers built (`controlward`, `project-control`, `emerauld` — 35 tools) + shared Stage-Then-Commit engine (`mcp/src/shared/staging.ts`)
3. **[Done]** Native local Ollama (**Qwen**, default `qwen3.8:27b`) MCP Host built (`mcp/src/host/` + `bin/controlward-mcp-host`) with bounded `num_ctx` and compact tool schemas
4. **[Done]** Native SwiftUI **Local AI** section wired into `ControlWard.app` (`LocalAssistant.swift`, `LocalAssistantView.swift`, `LocalAssistantTests.swift`)
5. **[Phase 2]** Build `mail-aggregator` (on `StageThenCommitStore`), `gap-analysis`, and `kairos` MCP servers inside `/Users/pharos_ai/Developer/controlward/mcp/`
