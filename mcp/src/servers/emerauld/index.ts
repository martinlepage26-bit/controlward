#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { formatToolResult } from "../../shared/http.js";
import { auditedVaultAppend, auditedVaultWrite, readVaultAuditLog } from "./audit.js";
import {
  grepVault,
  listWikiNotes,
  queryVaultGraph,
  readDailyLogs,
  readVaultNote,
  resolveVaultRoot,
  semanticSearchVault,
} from "./vault.js";

const server = new McpServer({
  name: "emerauld",
  version: "0.1.0",
});

const vaultRoot = () => resolveVaultRoot();

server.tool(
  "vault_grep",
  "Exact or regex search across the EMERAULD vault using ripgrep.",
  {
    pattern: z.string().min(1),
    subpath: z.string().optional().describe("Optional relative subdirectory inside EMERAULD (e.g. 'wiki', 'memory')."),
    max_results: z.number().int().min(1).max(100).optional(),
    ignore_case: z.boolean().optional(),
  },
  async ({ pattern, subpath, max_results, ignore_case }) => {
    try {
      return formatToolResult(grepVault(vaultRoot(), pattern, { subpath, maxResults: max_results, ignoreCase: ignore_case }));
    } catch (err) {
      return formatToolResult({ error: err instanceof Error ? err.message : String(err) }, true);
    }
  }
);

server.tool(
  "vault_search",
  "Semantic search across EMERAULD wiki notes (uses scripts/vsearch.py when vector store exists, with ranked keyword fallback).",
  {
    query: z.string().min(1),
    top_k: z.number().int().min(1).max(20).optional(),
  },
  async ({ query, top_k }) => {
    try {
      return formatToolResult(semanticSearchVault(vaultRoot(), query, top_k ?? 5));
    } catch (err) {
      return formatToolResult({ error: err instanceof Error ? err.message : String(err) }, true);
    }
  }
);

server.tool(
  "vault_read",
  "Read a specific note inside EMERAULD by relative path (confined to vault root).",
  {
    path: z.string().min(1).describe("Relative path inside EMERAULD, e.g. 'wiki/AI Infrastructure Stack.md'."),
    start_line: z.number().int().min(1).optional(),
    end_line: z.number().int().min(1).optional(),
  },
  async ({ path: relPath, start_line, end_line }) => {
    try {
      return formatToolResult(readVaultNote(vaultRoot(), relPath, { startLine: start_line, endLine: end_line }));
    } catch (err) {
      return formatToolResult({ error: err instanceof Error ? err.message : String(err) }, true);
    }
  }
);

server.tool(
  "vault_graph",
  "Query EMERAULD's .graph_store (summary metrics, top hubs, or a specific node and its edges).",
  {
    node: z.string().optional().describe("Optional substring to match node IDs/names and return related edges."),
    top_hubs: z.number().int().min(1).max(50).optional().describe("Optional number of highest-degree hub nodes to include."),
  },
  async ({ node, top_hubs }) => {
    try {
      return formatToolResult(queryVaultGraph(vaultRoot(), { node, topHubs: top_hubs }));
    } catch (err) {
      return formatToolResult({ error: err instanceof Error ? err.message : String(err) }, true);
    }
  }
);

server.tool(
  "vault_session_state",
  "Read EMERAULD session-state.md for cross-session continuity.",
  {
    start_line: z.number().int().min(1).optional(),
    end_line: z.number().int().min(1).optional(),
  },
  async ({ start_line, end_line }) => {
    try {
      return formatToolResult(readVaultNote(vaultRoot(), "session-state.md", { startLine: start_line, endLine: end_line }));
    } catch (err) {
      return formatToolResult({ error: err instanceof Error ? err.message : String(err) }, true);
    }
  }
);

server.tool(
  "vault_memory",
  "Read EMERAULD memory.md for durable business and system context.",
  {
    start_line: z.number().int().min(1).optional(),
    end_line: z.number().int().min(1).optional(),
  },
  async ({ start_line, end_line }) => {
    try {
      return formatToolResult(readVaultNote(vaultRoot(), "memory.md", { startLine: start_line, endLine: end_line }));
    } catch (err) {
      return formatToolResult({ error: err instanceof Error ? err.message : String(err) }, true);
    }
  }
);

server.tool(
  "vault_daily",
  "List recent EMERAULD daily logs in memory/daily/ or read a specific date's log.",
  {
    date: z.string().optional().describe("Optional date substring, e.g. '2026-11-19'."),
    recent: z.number().int().min(1).max(14).optional(),
  },
  async ({ date, recent }) => {
    try {
      return formatToolResult(readDailyLogs(vaultRoot(), { date, recent }));
    } catch (err) {
      return formatToolResult({ error: err instanceof Error ? err.message : String(err) }, true);
    }
  }
);

server.tool(
  "vault_wiki_list",
  "List EMERAULD wiki notes with parsed YAML frontmatter.",
  {
    query: z.string().optional().describe("Optional filename substring filter."),
    limit: z.number().int().min(1).max(200).optional(),
  },
  async ({ query, limit }) => {
    try {
      return formatToolResult(listWikiNotes(vaultRoot(), { query, limit }));
    } catch (err) {
      return formatToolResult({ error: err instanceof Error ? err.message : String(err) }, true);
    }
  }
);

server.tool(
  "vault_write",
  "Create or update a note inside EMERAULD with mandatory append-only audit logging to _AUDIT/mcp-writes.jsonl.",
  {
    target: z.string().min(1).describe("Relative path inside EMERAULD (cannot target protected audit or git paths)."),
    content: z.string().describe("Full file content to write atomically."),
    source: z.string().min(1).describe("What triggered this write (e.g. 'user_request', 'lead_triage', 'session_handoff')."),
    user_requested: z.boolean().describe("True if Martin explicitly requested this write."),
    agent: z.string().optional().describe("Optional agent/session identifier; defaults to EMERAULD_AGENT_ID."),
    overwrite: z.boolean().optional().describe("If false, fails when the file already exists (default true)."),
  },
  async (params) => {
    try {
      const result = auditedVaultWrite(vaultRoot(), params);
      return formatToolResult({
        ok: true,
        target: result.entry.target,
        action: result.entry.action,
        timestamp: result.entry.timestamp,
        sha256_before: result.entry.sha256_before,
        sha256_after: result.entry.sha256_after,
        audit_logged_to: "_AUDIT/mcp-writes.jsonl",
      });
    } catch (err) {
      return formatToolResult({ error: err instanceof Error ? err.message : String(err) }, true);
    }
  }
);

server.tool(
  "vault_append",
  "Append content to a note inside EMERAULD with mandatory append-only audit logging to _AUDIT/mcp-writes.jsonl.",
  {
    target: z.string().min(1).describe("Relative path inside EMERAULD."),
    content: z.string().min(1).describe("Content to append."),
    source: z.string().min(1).describe("What triggered this append."),
    user_requested: z.boolean().describe("True if Martin explicitly requested this append."),
    agent: z.string().optional(),
    ensure_newline: z.boolean().optional().describe("Ensure a newline separates existing content and appended text (default true)."),
  },
  async (params) => {
    try {
      const result = auditedVaultAppend(vaultRoot(), params);
      return formatToolResult({
        ok: true,
        target: result.entry.target,
        action: result.entry.action,
        timestamp: result.entry.timestamp,
        sha256_before: result.entry.sha256_before,
        sha256_after: result.entry.sha256_after,
        audit_logged_to: "_AUDIT/mcp-writes.jsonl",
      });
    } catch (err) {
      return formatToolResult({ error: err instanceof Error ? err.message : String(err) }, true);
    }
  }
);

server.tool(
  "vault_audit_log",
  "Inspect recent auditable MCP write entries from EMERAULD/_AUDIT/mcp-writes.jsonl.",
  {
    limit: z.number().int().min(1).max(200).optional(),
    target: z.string().optional().describe("Optional target path substring filter."),
    agent: z.string().optional().describe("Optional agent identifier substring filter."),
  },
  async ({ limit, target, agent }) => {
    try {
      return formatToolResult(readVaultAuditLog(vaultRoot(), { limit, target, agent }));
    } catch (err) {
      return formatToolResult({ error: err instanceof Error ? err.message : String(err) }, true);
    }
  }
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error("emerauld MCP server fatal error:", err);
  process.exit(1);
});
