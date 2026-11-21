import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { assertLoopbackUrl, DEFAULT_NUM_CTX, OllamaClient, PRIMARY_TOOL_MODEL } from "../src/host/ollama.js";
import { startLocalMcpHost } from "../src/host/server.js";

test("assertLoopbackUrl rejects external hosts so local CRM data never leaves the Mac", () => {
  assert.equal(assertLoopbackUrl("http://127.0.0.1:11434/"), "http://127.0.0.1:11434");
  assert.equal(assertLoopbackUrl("http://localhost:11434"), "http://localhost:11434");
  assert.throws(() => assertLoopbackUrl("https://api.example.com"), /Refused non-loopback/);
  assert.throws(() => assertLoopbackUrl("http://192.168.1.20:11434"), /Refused non-loopback/);
});

test("OllamaClient.resolveModel selects qwen3.8:27b (or installed Qwen chat model) and ignores embed models", () => {
  const client = new OllamaClient("http://127.0.0.1:11434");
  const installed = [
    { name: "nomic-embed-text:latest", size: 274_000_000 },
    { name: PRIMARY_TOOL_MODEL, size: 18_000_000_000 },
  ];
  assert.equal(client.resolveModel("auto", installed, true), PRIMARY_TOOL_MODEL);
  assert.equal(
    client.resolveModel("auto", [{ name: "nomic-embed-text:latest", size: 1 }, { name: "qwen2.5:14b", size: 1 }], true),
    "qwen2.5:14b"
  );
  assert.equal(client.resolveModel("qwen3:8b", installed, true), "qwen3:8b");
});

test("Local MCP Host executes multi-turn Ollama tool calling against live MCP servers on 127.0.0.1", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "cw-host-test-"));
  const wsPath = path.join(tmpDir, "workspace.json");
  fs.writeFileSync(
    wsPath,
    JSON.stringify({
      business: { name: "PHAROS AI", industry: "Governance" },
      leads: [{ id: "l-1", name: "Camille Test", status: "new" }],
      tasks: [{ id: "t-1", title: "Review governance audit", status: "open" }],
      exposureFindings: [],
      activity: [],
      controlWard: { projectLinks: [], captures: [], mail: { messages: [] } },
    })
  );

  // Mock Ollama server that issues a tool_call on turn 1, then summarizes tool result on turn 2
  let chatCalls = 0;
  const mockOllama = http.createServer(async (req, res) => {
    res.setHeader("content-type", "application/json");
    if (req.url === "/api/tags") {
      res.end(
        JSON.stringify({
          models: [
            { name: PRIMARY_TOOL_MODEL, size: 18_000_000_000 },
            { name: "nomic-embed-text:latest", size: 274_000_000 },
          ],
        })
      );
      return;
    }
    if (req.url === "/api/chat" && req.method === "POST") {
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(c as Buffer);
      const body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as {
        model: string;
        options?: { num_ctx?: number };
        messages: Array<{ role: string; content: string; tool_name?: string }>;
        tools?: Array<{ function: { name: string } }>;
      };
      chatCalls += 1;

      if (chatCalls === 1) {
        assert.equal(body.model, PRIMARY_TOOL_MODEL);
        assert.equal(body.options?.num_ctx, DEFAULT_NUM_CTX);
        assert.ok((body.tools?.length ?? 0) >= 30, "expected aggregated MCP tools");
        res.end(
          JSON.stringify({
            model: body.model,
            done: true,
            message: {
              role: "assistant",
              content: "",
              tool_calls: [{ function: { name: "cw_workspace_summary", arguments: {} } }],
            },
          })
        );
        return;
      }

      const toolMsg = body.messages.find((m) => m.role === "tool" && m.tool_name === "cw_workspace_summary");
      assert.ok(toolMsg, "expected tool message fed back to Ollama");
      const summary = JSON.parse(toolMsg.content);
      res.end(
        JSON.stringify({
          model: body.model,
          done: true,
          message: {
            role: "assistant",
            content: `Workspace has ${summary.counts.leads} lead and ${summary.highlights.openTasks} open task.`,
          },
        })
      );
      return;
    }
    res.statusCode = 404;
    res.end("{}");
  });
  await new Promise<void>((resolve) => mockOllama.listen(0, "127.0.0.1", () => resolve()));
  const ollamaPort = (mockOllama.address() as { port: number }).port;

  const prevWs = process.env.CONTROLWARD_WORKSPACE_PATH;
  process.env.CONTROLWARD_WORKSPACE_PATH = wsPath;
  const host = await startLocalMcpHost({
    port: 0,
    ollamaUrl: `http://127.0.0.1:${ollamaPort}`,
  });

  try {
    // 1. Health check
    const healthRes = await fetch(`${host.url}/v1/health`);
    const health = (await healthRes.json()) as {
      ok: boolean;
      totalTools: number;
      ollama: { reachable: boolean; models: string[] };
      mcpServers: Array<{ name: string; connected: boolean }>;
    };
    assert.equal(health.ok, true);
    assert.equal(health.ollama.reachable, true);
    assert.ok(health.ollama.models.includes(PRIMARY_TOOL_MODEL));
    assert.equal(health.mcpServers.filter((s) => s.connected).length, 3);
    assert.equal(health.totalTools, 35);

    // 2. End-to-end local Ollama + MCP tool calling turn
    const chatRes = await fetch(`${host.url}/v1/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ prompt: "Give me a workspace summary", model: "auto" }),
    });
    const chat = (await chatRes.json()) as {
      model: string;
      reply: string;
      toolTrace: Array<{ server: string; tool: string; ok: boolean }>;
    };
    assert.equal(chat.model, PRIMARY_TOOL_MODEL);
    assert.equal(chat.reply, "Workspace has 1 lead and 1 open task.");
    assert.equal(chat.toolTrace.length, 1);
    assert.equal(chat.toolTrace[0].server, "controlward");
    assert.equal(chat.toolTrace[0].tool, "cw_workspace_summary");
    assert.equal(chat.toolTrace[0].ok, true);
  } finally {
    if (prevWs === undefined) delete process.env.CONTROLWARD_WORKSPACE_PATH;
    else process.env.CONTROLWARD_WORKSPACE_PATH = prevWs;
    await host.close();
    mockOllama.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
