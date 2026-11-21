# ControlWard Native Local AI & MCP Suite

Consolidated inside `/Users/pharos_ai/Developer/controlward/mcp/`.

Runs **100% natively on-device** using **Ollama** (**Qwen**, default `qwen3.8:27b`) as ControlWard's own MCP Host — **no Claude, Antigravity, or Codex required** — wired directly into ControlWard's native SwiftUI **Local AI** tab.

## Quick Start (100% Native Local)

```bash
# 1. Start the loopback-only local MCP host (connects Ollama + all 3 MCP servers on 127.0.0.1:41920)
/Users/pharos_ai/Developer/controlward/bin/controlward-mcp-host

# 2. Or ask directly from Terminal (no external AI runtime needed)
cd /Users/pharos_ai/Developer/controlward/mcp
npm run chat -- --model qwen3.8:27b "Summarize my open ControlWard tasks and Project Control health"
npm run chat -- --model auto "Call cw_workspace_summary and report lead and task counts"
```

Inside **ControlWard.app**, open **Local AI** in the sidebar:
- Speaks exclusively to loopback (`127.0.0.1:41920` for full MCP tool orchestration, or direct `127.0.0.1:11434` Ollama fallback).
- Auto-selects your installed **Qwen** model (`qwen3.8:27b` or any pulled Qwen variant) with bounded `num_ctx: 8192` for 24 GB Apple Silicon unified memory.
- Displays verifiable **Tool trace receipts** for every MCP tool executed.

## Phase 1 MCP Servers (35 Live Tools)

| Server | Entrypoint | Tools |
|---|---|---|
| `controlward` | `dist/src/servers/controlward/index.js` | 12 tools — `pharos-contextward-api` edge routes + read-only local `workspace.json` |
| `project-control` | `dist/src/servers/project-control/index.js` | 12 tools — bridges live `project-control` Worker (`/mcp` + `/api/items` intake + `/api/health`) |
| `emerauld` | `dist/src/servers/emerauld/index.js` | 11 tools — vault search/read/graph + **auditable writes** logged to `EMERAULD/_AUDIT/mcp-writes.jsonl` |

## Build & Test

```bash
cd /Users/pharos_ai/Developer/controlward/mcp
npm install
npm run build
npm test
```

## Environment Variables (Optional — secrets stay out of Git)

- `OLLAMA_URL` — default: `http://127.0.0.1:11434` (loopback-only enforced)
- `CONTROLWARD_MCP_HOST_PORT` — default: `41920` (binds `127.0.0.1` only)
- `CONTROLWARD_API_URL` — default: `https://pharos-contextward-api.ml-c38.workers.dev`
- `CONTROLWARD_WORKSPACE_PATH` — default: `~/Library/Containers/com.pharos.contextward/Data/Library/Application Support/Contextward/workspace.json`
- `PHAROS_API_KEY`, `LEADGEN_PUSH_KEY`, `INTAKE_KEY` — authenticated ControlWard edge routes
- `PROJECT_CONTROL_URL` — default: `https://project-control.ml-c38.workers.dev`
- `PROJECT_CONTROL_TOKEN`, `PROJECT_CONTROL_FEED_TOKEN` — Project Control `/mcp` and `/api/items`
- `EMERAULD_VAULT_PATH` — default: `/Users/pharos_ai/Documents/EMERAULD`
- `EMERAULD_AGENT_ID` — stamped into `EMERAULD/_AUDIT/mcp-writes.jsonl` (defaults to `controlward-local-host`)

## Optional External Coding-Agent Configs

Not required for native ControlWard operation, but provided in `configs/` if you also want Claude Code, Antigravity, Codex, or Hermes to access the same MCP servers.
