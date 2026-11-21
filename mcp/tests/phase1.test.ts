import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { StageThenCommitStore } from "../src/shared/staging.js";

const REPO_ROOT = path.resolve(import.meta.dirname, "..", "..");

function serverBin(name: string): string {
  return path.join(REPO_ROOT, "dist", "src", "servers", name, "index.js");
}

async function connectServer(name: string, env: Record<string, string> = {}) {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [serverBin(name)],
    env: { ...process.env, ...env } as Record<string, string>,
  });
  const client = new Client({ name: "phase1-test", version: "0.1.0" });
  await client.connect(transport);
  return { client, transport };
}

function parseTextResult(res: Awaited<ReturnType<Client["callTool"]>>) {
  const content = res.content as Array<{ type: string; text?: string }>;
  const text = content.find((c) => c.type === "text")?.text ?? "";
  return JSON.parse(text);
}

test("StageThenCommitStore enforces stage -> single-use commit, cancel, expiry, and audit log", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "cw-stage-"));
  const auditPath = path.join(tmpDir, "stage-audit.jsonl");

  try {
    const store = new StageThenCommitStore<{ to: string }>({ ttlMs: 60_000, auditLogPath: auditPath });
    const staged = store.stage("mail_send", "Send to camille@example.test", { to: "camille@example.test" });
    assert.ok(staged.action_id.startsWith("stg_"));
    assert.equal(store.listPending().length, 1);

    // Single-use commit
    const committed = store.consume(staged.action_id);
    assert.equal(committed.payload.to, "camille@example.test");
    assert.equal(store.listPending().length, 0);

    // Replay must fail
    assert.throws(() => store.consume(staged.action_id), /not found or expired/);

    // Cancel path
    const second = store.stage("mail_trash", "Trash msg 1", { to: "x" });
    assert.equal(store.cancel(second.action_id), true);
    assert.throws(() => store.consume(second.action_id), /not found or expired/);

    // Expiry path
    const shortStore = new StageThenCommitStore({ ttlMs: -1 });
    const expired = shortStore.stage("mail_send", "Expired", {});
    assert.throws(() => shortStore.consume(expired.action_id), /not found or expired/);

    // Audit file should have 5 lines (staged, committed, rejected, staged, cancelled, rejected)
    const lines = fs.readFileSync(auditPath, "utf8").trim().split("\n");
    assert.ok(lines.length >= 5);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("controlward MCP server: stdio tools/list, local workspace read/search, and edge API bridge", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "cw-ws-"));
  const wsPath = path.join(tmpDir, "workspace.json");
  fs.writeFileSync(
    wsPath,
    JSON.stringify({
      business: { name: "PHAROS AI", industry: "Governance" },
      leads: [
        { id: "lead-1", name: "Camille Bouchard", company: "Lavoie", status: "new", email: "camille@example.test" },
        { id: "lead-2", name: "Alex Tremblay", company: "Northbound", status: "qualified", email: "alex@example.test" },
      ],
      tasks: [
        { id: "t-1", title: "Follow up Camille", status: "open" },
        { id: "t-2", title: "Archive deck", status: "completed" },
      ],
      exposureFindings: [{ id: "f-1", severity: "high", resolved: false, title: "Test finding" }],
      activity: [{ id: "a-1", kind: "lead", message: "Imported Camille", createdAt: "2026-11-19T12:00:00Z" }],
      controlWard: { projectLinks: [], captures: [], mail: { messages: [] } },
    })
  );

  // Spin up mock edge API
  const mockServer = http.createServer((req, res) => {
    res.setHeader("content-type", "application/json");
    if (req.url === "/v1/health") {
      res.end(JSON.stringify({ ok: true, service: "pharos-contextward-api", environment: "test", storage: "d1" }));
      return;
    }
    if (req.url === "/v1/auth/check" && req.headers.authorization === "Bearer test-pharos-key") {
      res.end(JSON.stringify({ ok: true, authenticated: true }));
      return;
    }
    res.statusCode = 401;
    res.end(JSON.stringify({ error: "unauthorized" }));
  });
  await new Promise<void>((resolve) => mockServer.listen(0, "127.0.0.1", () => resolve()));
  const port = (mockServer.address() as { port: number }).port;

  const { client, transport } = await connectServer("controlward", {
    CONTROLWARD_API_URL: `http://127.0.0.1:${port}`,
    CONTROLWARD_WORKSPACE_PATH: wsPath,
    PHAROS_API_KEY: "test-pharos-key",
  });

  try {
    const tools = await client.listTools();
    const names = tools.tools.map((t) => t.name);
    assert.ok(names.includes("cw_health"));
    assert.ok(names.includes("cw_workspace_summary"));
    assert.ok(names.includes("cw_workspace_search"));
    assert.equal(names.length, 12);

    const health = parseTextResult(await client.callTool({ name: "cw_health", arguments: {} }));
    assert.equal(health.ok, true);
    assert.equal(health.storage, "d1");

    const auth = parseTextResult(await client.callTool({ name: "cw_auth_check", arguments: {} }));
    assert.equal(auth.authenticated, true);

    const summary = parseTextResult(await client.callTool({ name: "cw_workspace_summary", arguments: {} }));
    assert.equal(summary.counts.leads, 2);
    assert.equal(summary.highlights.openTasks, 1);
    assert.equal(summary.highlights.unresolvedExposureFindings, 1);

    const search = parseTextResult(
      await client.callTool({ name: "cw_workspace_search", arguments: { query: "camille" } })
    );
    assert.equal(search.count, 2); // lead-1 and task t-1

    const activity = parseTextResult(await client.callTool({ name: "cw_activity_log", arguments: { limit: 5 } }));
    assert.equal(activity.entries.length, 1);
  } finally {
    await transport.close();
    mockServer.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("project-control MCP server: bridges /mcp tools and idempotent /api/items intake", async () => {
  const seenItems = new Set<string>();
  const mockServer = http.createServer(async (req, res) => {
    res.setHeader("content-type", "application/json");
    if (req.url === "/api/health") {
      res.end(JSON.stringify({ ok: true, version: "2.0.0" }));
      return;
    }
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {};

    if (req.url === "/mcp" && req.headers.authorization === "Bearer pc-token") {
      if (body.params?.name === "list_projects") {
        res.end(
          JSON.stringify({
            jsonrpc: "2.0",
            id: body.id,
            result: {
              content: [
                {
                  type: "text",
                  text: JSON.stringify({
                    projects: [{ id: "kpji3kub", title: "ContextWard", status: "Active", workspace: "pharos" }],
                    restricted_not_shown: 2,
                  }),
                },
              ],
            },
          })
        );
        return;
      }
    }

    if (req.url === "/api/items" && req.method === "POST" && req.headers.authorization === "Bearer pc-feed") {
      const key = `${body.source}:${body.source_id}`;
      if (seenItems.has(key)) {
        res.statusCode = 409;
        res.end(JSON.stringify({ error: "duplicate", id: "item_existing_1" }));
        return;
      }
      seenItems.add(key);
      res.statusCode = 201;
      res.end(JSON.stringify({ id: "item_existing_1", ...body, project_id: null }));
      return;
    }

    res.statusCode = 401;
    res.end(JSON.stringify({ error: "unauthorized" }));
  });
  await new Promise<void>((resolve) => mockServer.listen(0, "127.0.0.1", () => resolve()));
  const port = (mockServer.address() as { port: number }).port;

  const { client, transport } = await connectServer("project-control", {
    PROJECT_CONTROL_URL: `http://127.0.0.1:${port}`,
    PROJECT_CONTROL_TOKEN: "pc-token",
    PROJECT_CONTROL_FEED_TOKEN: "pc-feed",
  });

  try {
    const tools = await client.listTools();
    assert.equal(tools.tools.length, 12);

    const health = parseTextResult(await client.callTool({ name: "pc_health", arguments: {} }));
    assert.equal(health.ok, true);

    const search = parseTextResult(
      await client.callTool({ name: "pc_project_search", arguments: { query: "contextward" } })
    );
    assert.equal(search.count, 1);
    assert.equal(search.restricted_not_shown, 2);

    const first = parseTextResult(
      await client.callTool({
        name: "pc_intake_create",
        arguments: { source: "controlward", source_id: "lead:1", summary: "Review inbound lead" },
      })
    );
    assert.equal(first.id, "item_existing_1");

    // Second identical call returns HTTP 409 handled cleanly as retained duplicate
    const dup = parseTextResult(
      await client.callTool({
        name: "pc_intake_create",
        arguments: { source: "controlward", source_id: "lead:1", summary: "Review inbound lead" },
      })
    );
    assert.equal(dup.duplicate, true);
    assert.equal(dup.existing_id, "item_existing_1");
  } finally {
    await transport.close();
    mockServer.close();
  }
});

test("emerauld MCP server: reads, auditable writes/appends, changelog tracking, and protection boundaries", async () => {
  const tmpVault = fs.mkdtempSync(path.join(os.tmpdir(), "emerauld-test-"));
  fs.mkdirSync(path.join(tmpVault, "wiki"), { recursive: true });
  fs.mkdirSync(path.join(tmpVault, ".graph_store"), { recursive: true });
  fs.writeFileSync(path.join(tmpVault, "session-state.md"), "# Session State\nActive focus: ControlWard MCP.\n");
  fs.writeFileSync(path.join(tmpVault, "memory.md"), "# Memory\nPHAROS AI governance practice.\n");
  fs.writeFileSync(
    path.join(tmpVault, "wiki", "ControlWard Note.md"),
    "---\ntitle: ControlWard Note\nstatus: active\n---\nControlWard connects CRM and Project Control.\n"
  );
  fs.writeFileSync(path.join(tmpVault, ".graph_store", "summary.json"), JSON.stringify({ nodes: 1, edges: 0 }));

  const { client, transport } = await connectServer("emerauld", {
    EMERAULD_VAULT_PATH: tmpVault,
    EMERAULD_AGENT_ID: "test-harness/1",
  });

  try {
    const tools = await client.listTools();
    assert.equal(tools.tools.length, 11);

    const session = parseTextResult(await client.callTool({ name: "vault_session_state", arguments: {} }));
    assert.match(session.content, /ControlWard MCP/);

    const search = parseTextResult(
      await client.callTool({ name: "vault_search", arguments: { query: "ControlWard CRM", top_k: 3 } })
    );
    assert.equal(search.mode, "keyword_fallback");
    assert.ok(search.count >= 1);

    const graph = parseTextResult(await client.callTool({ name: "vault_graph", arguments: {} }));
    assert.equal(graph.summary.nodes, 1);

    // Auditable write
    const w = parseTextResult(
      await client.callTool({
        name: "vault_write",
        arguments: {
          target: "wiki/MCP Test Note.md",
          content: "# MCP Test\nLine 1\n",
          source: "unit_test",
          user_requested: true,
        },
      })
    );
    assert.equal(w.ok, true);
    assert.equal(w.action, "create");

    // Auditable append
    const a = parseTextResult(
      await client.callTool({
        name: "vault_append",
        arguments: {
          target: "wiki/MCP Test Note.md",
          content: "Line 2\n",
          source: "unit_test_append",
          user_requested: false,
        },
      })
    );
    assert.equal(a.ok, true);
    assert.equal(a.action, "append");

    // Verify audit log recorded both with hashes & diffs
    const log = parseTextResult(await client.callTool({ name: "vault_audit_log", arguments: { limit: 10 } }));
    assert.equal(log.total, 2);
    assert.equal(log.entries[0].action, "append");
    assert.equal(log.entries[0].agent, "test-harness/1");
    assert.equal(log.entries[1].action, "create");

    // Tampering with audit log itself must be refused
    const tamper = await client.callTool({
      name: "vault_write",
      arguments: {
        target: "_AUDIT/mcp-writes.jsonl",
        content: "",
        source: "tamper_attempt",
        user_requested: false,
      },
    });
    assert.equal(tamper.isError, true);

    // Path traversal must be refused
    const escape = await client.callTool({
      name: "vault_read",
      arguments: { path: "../../etc/passwd" },
    });
    assert.equal(escape.isError, true);
  } finally {
    await transport.close();
    fs.rmSync(tmpVault, { recursive: true, force: true });
  }
});
