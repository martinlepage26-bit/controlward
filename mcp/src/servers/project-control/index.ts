#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { formatToolResult } from "../../shared/http.js";
import { ProjectControlClient, loadProjectControlConfig } from "./client.js";

const PROJECT_STATUSES = [
  "Candidate",
  "Active",
  "Waiting",
  "Scheduled",
  "Blocked",
  "Parked",
  "Completed",
  "Abandoned",
] as const;

const INCIDENT_CHANNELS = [
  "AI conversation",
  "Email",
  "Meeting or conversation",
  "Web portal",
  "Document or file",
  "Phone or messaging",
  "Idea while mobile",
  "Other",
] as const;

const server = new McpServer({
  name: "project-control",
  version: "0.1.0",
});

const pc = new ProjectControlClient(loadProjectControlConfig());

server.tool(
  "pc_health",
  "Check the Project Control Worker health endpoint.",
  {},
  async () => {
    const res = await pc.health();
    return formatToolResult(res.ok ? res.data : { error: res.error, status: res.status }, !res.ok);
  }
);

server.tool(
  "pc_projects_list",
  "List projects exposed to this Project Control connection (restricted projects remain hidden per register authority).",
  {
    status: z.enum(PROJECT_STATUSES).optional().describe("Optional status filter."),
  },
  async ({ status }) => {
    const res = await pc.callRemoteMcpTool("list_projects", status ? { status } : {});
    return formatToolResult(res.ok ? res.data : { error: res.error, status: res.status }, !res.ok);
  }
);

server.tool(
  "pc_project_get",
  "Retrieve a single exposed project by ID, including notes when exposure is Allowed.",
  {
    id: z.string().min(1),
  },
  async ({ id }) => {
    const res = await pc.callRemoteMcpTool("get_project", { id });
    return formatToolResult(res.ok ? res.data : { error: res.error, status: res.status }, !res.ok);
  }
);

server.tool(
  "pc_project_search",
  "Search exposed projects by substring across title, outcome, domain, workspace, or tags.",
  {
    query: z.string().min(1),
    status: z.enum(PROJECT_STATUSES).optional(),
  },
  async ({ query, status }) => {
    const res = await pc.callRemoteMcpTool("list_projects", status ? { status } : {});
    if (!res.ok) return formatToolResult({ error: res.error, status: res.status }, true);
    const data = res.data as { projects?: Array<Record<string, unknown>>; restricted_not_shown?: number };
    const q = query.toLowerCase();
    const matches = (data.projects ?? []).filter((p) => JSON.stringify(p).toLowerCase().includes(q));
    return formatToolResult({
      query,
      count: matches.length,
      restricted_not_shown: data.restricted_not_shown ?? 0,
      projects: matches,
    });
  }
);

server.tool(
  "pc_exceptions_list",
  "Retrieve global Project Control exception counts (active without next action, past review, passed deadlines, ageing candidates).",
  {},
  async () => {
    const res = await pc.callRemoteMcpTool("list_exceptions", {});
    return formatToolResult(res.ok ? res.data : { error: res.error, status: res.status }, !res.ok);
  }
);

server.tool(
  "pc_deadlines_list",
  "List upcoming hard deadlines within a window (default 30 days, max 120).",
  {
    days: z.number().int().min(1).max(120).optional(),
  },
  async ({ days }) => {
    const res = await pc.callRemoteMcpTool("list_upcoming_deadlines", days ? { days } : {});
    return formatToolResult(res.ok ? res.data : { error: res.error, status: res.status }, !res.ok);
  }
);

server.tool(
  "pc_activity_history",
  "Read recent Project Control activity events (restricted projects appear without identifying detail).",
  {
    limit: z.number().int().min(1).max(200).optional(),
  },
  async ({ limit }) => {
    const res = await pc.callRemoteMcpTool("get_activity_history", limit ? { limit } : {});
    return formatToolResult(res.ok ? res.data : { error: res.error, status: res.status }, !res.ok);
  }
);

server.tool(
  "pc_note_add",
  "Append a note or change proposal to an exposed project. Proposals are appended for Martin to decide in the dashboard.",
  {
    project_id: z.string().min(1),
    body: z.string().min(1),
    kind: z.enum(["note", "proposal"]).default("note"),
  },
  async ({ project_id, body, kind }) => {
    const res = await pc.callRemoteMcpTool("add_project_note", { project_id, body, kind });
    return formatToolResult(res.ok ? res.data : { error: res.error, status: res.status }, !res.ok);
  }
);

server.tool(
  "pc_candidate_create",
  "Record a candidate or AI-suggestion in Project Control. Set observed=true ONLY for explicit user-requested or externally observed obligations (with source).",
  {
    title: z.string().min(1),
    workspace: z.string().min(1).describe("Placeable Project Control workspace ID."),
    outcome: z.string().optional(),
    deadline: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Expected YYYY-MM-DD").optional(),
    observed: z.boolean().optional(),
    source: z.string().optional(),
  },
  async (args) => {
    const res = await pc.callRemoteMcpTool("create_candidate", args);
    return formatToolResult(res.ok ? res.data : { error: res.error, status: res.status }, !res.ok);
  }
);

server.tool(
  "pc_incident_log",
  "Log a diagnostic capture/slippage incident (something that resurfaced late or felt lost).",
  {
    what: z.string().min(1),
    arrived: z.string().optional(),
    channel: z.enum(INCIDENT_CHANNELS).optional(),
  },
  async (args) => {
    const res = await pc.callRemoteMcpTool("log_incident", args);
    return formatToolResult(res.ok ? res.data : { error: res.error, status: res.status }, !res.ok);
  }
);

server.tool(
  "pc_intake_create",
  "File an unassigned intake item into Project Control (POST /api/items). Idempotent per (source, source_id); retains existing item on 409.",
  {
    source: z.string().min(1).describe("Originating system, e.g. 'controlward', 'mail', 'kairos'."),
    source_id: z.string().min(1).describe("Stable source identity for deduplication."),
    summary: z.string().min(1).describe("Short editable summary for inbox triage."),
    link: z.string().optional().describe("Optional reference link."),
    metadata: z.record(z.unknown()).optional().describe("Optional structured metadata."),
  },
  async (item) => {
    const res = await pc.createIntakeItem(item);
    return formatToolResult(res.ok ? res.data : { error: res.error, status: res.status, details: res.data }, !res.ok);
  }
);

server.tool(
  "pc_intake_list",
  "List intake items in Project Control (requires owner-role PROJECT_CONTROL_TOKEN).",
  {},
  async () => {
    const res = await pc.listIntakeItems();
    return formatToolResult(res.ok ? res.data : { error: res.error, status: res.status }, !res.ok);
  }
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error("project-control MCP server fatal error:", err);
  process.exit(1);
});
