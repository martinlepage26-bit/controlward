#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { formatToolResult } from "../../shared/http.js";
import { ControlWardEdgeClient, loadEdgeConfig } from "./edge.js";
import {
  WORKSPACE_COLLECTIONS,
  getWorkspaceSummary,
  readActivityLog,
  readWorkspaceCollection,
  searchWorkspace,
} from "./workspace.js";

const server = new McpServer({
  name: "controlward",
  version: "0.1.0",
});

const edge = new ControlWardEdgeClient(loadEdgeConfig());

server.tool(
  "cw_health",
  "Check pharos-contextward-api edge health (environment and D1 storage status).",
  {},
  async () => {
    const res = await edge.health();
    return formatToolResult(res.ok ? res.data : { error: res.error, status: res.status }, !res.ok);
  }
);

server.tool(
  "cw_auth_check",
  "Verify that PHAROS_API_KEY is valid against pharos-contextward-api.",
  {},
  async () => {
    const res = await edge.authCheck();
    return formatToolResult(res.ok ? res.data : { error: res.error, status: res.status }, !res.ok);
  }
);

server.tool(
  "cw_leads_list",
  "Pull unacked leads from the ControlWard edge lead inbox with cursor pagination.",
  {
    since: z.number().int().min(0).optional().describe("Cursor sequence number to fetch leads after."),
    limit: z.number().int().min(1).max(200).optional().describe("Max leads to return (default 100, max 200)."),
  },
  async ({ since, limit }) => {
    const res = await edge.listLeads({ since, limit });
    return formatToolResult(res.ok ? res.data : { error: res.error, status: res.status }, !res.ok);
  }
);

server.tool(
  "cw_leads_ack",
  "Acknowledge pulled lead inbox entries by source_id and seq (clears their edge payload).",
  {
    acks: z
      .array(
        z.object({
          source_id: z.string().min(1).max(128),
          seq: z.number().int().min(1),
        })
      )
      .min(1)
      .max(500),
  },
  async ({ acks }) => {
    const res = await edge.ackLeads(acks);
    return formatToolResult(res.ok ? res.data : { error: res.error, status: res.status }, !res.ok);
  }
);

server.tool(
  "cw_leads_push",
  "Push inbound-form or synthetic test leads (or retractions) to the ControlWard edge inbox. Enforces S3-R16 provenance.",
  {
    leads: z.array(z.record(z.unknown())).max(100).default([]),
    retract: z.array(z.string().min(1).max(128)).max(100).optional(),
  },
  async ({ leads, retract }) => {
    const res = await edge.pushLeads({ leads, retract });
    return formatToolResult(res.ok ? res.data : { error: res.error, status: res.status, details: res.data }, !res.ok);
  }
);

server.tool(
  "cw_exchange_push",
  "Push a contextward.exchange.v1 snapshot packet to pharos-contextward-api with an Idempotency-Key.",
  {
    payload: z.record(z.unknown()).describe("Exchange payload fields (schemaVersion defaults to contextward.exchange.v1)."),
    idempotency_key: z.string().min(1).optional().describe("Optional idempotency key; generated automatically if omitted."),
  },
  async ({ payload, idempotency_key }) => {
    const res = await edge.exchangePush(payload, idempotency_key);
    return formatToolResult(res.ok ? res.data : { error: res.error, status: res.status, details: res.data }, !res.ok);
  }
);

server.tool(
  "cw_intake_list",
  "List recent intake leads from pharos-contextward-api (up to 100, or a single intake ID).",
  {
    id: z.string().optional().describe("Optional intake ID (in_...)."),
  },
  async ({ id }) => {
    const res = await edge.listIntake(id);
    return formatToolResult(res.ok ? res.data : { error: res.error, status: res.status }, !res.ok);
  }
);

server.tool(
  "cw_intake_submit",
  "Submit a lead to POST /v1/intake (routes by interest, inserts into lead inbox and Project Control intake).",
  {
    name: z.string().min(1).max(120),
    email: z.string().email().max(254),
    company: z.string().max(200).optional(),
    interest: z
      .enum([
        "kairos",
        "contextward",
        "quickscan",
        "pharos",
        "security",
        "lavoie",
        "fba",
        "secondact",
        "aid",
        "northbound",
        "meta-ads",
        "research",
      ])
      .optional(),
    source: z.string().max(40).optional(),
    note: z.string().max(500).optional(),
    test: z.boolean().optional(),
  },
  async (input) => {
    const res = await edge.submitIntake(input);
    return formatToolResult(res.ok ? res.data : { error: res.error, status: res.status, details: res.data }, !res.ok);
  }
);

server.tool(
  "cw_workspace_summary",
  "Read a high-level summary of the local ControlWard workspace.json (record counts, open tasks, connector health).",
  {},
  async () => {
    try {
      return formatToolResult(getWorkspaceSummary());
    } catch (err) {
      return formatToolResult({ error: err instanceof Error ? err.message : String(err) }, true);
    }
  }
);

server.tool(
  "cw_workspace_read",
  "Read records from a local ControlWard workspace collection (read-only) with pagination and optional filters.",
  {
    collection: z.enum([...WORKSPACE_COLLECTIONS, "controlWard"]),
    status: z.string().optional().describe("Filter by status, stage, or state (case-insensitive)."),
    severity: z.string().optional().describe("Filter by severity or priority (case-insensitive)."),
    resolved: z.boolean().optional().describe("Filter by resolved boolean (e.g. exposureFindings)."),
    limit: z.number().int().min(1).max(200).optional(),
    offset: z.number().int().min(0).optional(),
  },
  async ({ collection, status, severity, resolved, limit, offset }) => {
    try {
      return formatToolResult(readWorkspaceCollection(collection, { status, severity, resolved, limit, offset }));
    } catch (err) {
      return formatToolResult({ error: err instanceof Error ? err.message : String(err) }, true);
    }
  }
);

server.tool(
  "cw_workspace_search",
  "Search across local ControlWard workspace records (leads, contacts, companies, opportunities, tasks, notes, signals, etc.).",
  {
    query: z.string().min(1),
    collections: z.array(z.enum(WORKSPACE_COLLECTIONS)).optional(),
    limit: z.number().int().min(1).max(100).optional(),
  },
  async ({ query, collections, limit }) => {
    try {
      return formatToolResult(searchWorkspace(query, { collections, limit }));
    } catch (err) {
      return formatToolResult({ error: err instanceof Error ? err.message : String(err) }, true);
    }
  }
);

server.tool(
  "cw_activity_log",
  "Read recent entries from the local ControlWard activity register.",
  {
    kind: z.string().optional().describe("Optional activity kind filter."),
    query: z.string().optional().describe("Optional substring search."),
    limit: z.number().int().min(1).max(200).optional(),
  },
  async ({ kind, query, limit }) => {
    try {
      return formatToolResult(readActivityLog({ kind, query, limit }));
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
  console.error("controlward MCP server fatal error:", err);
  process.exit(1);
});
