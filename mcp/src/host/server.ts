#!/usr/bin/env node
import http from "node:http";
import { LocalMcpPool, type McpServerSpec } from "./mcpPool.js";
import { FAST_LOCAL_MODEL, OllamaClient, PRIMARY_TOOL_MODEL } from "./ollama.js";
import { runLocalOrchestration, type ChatTurnInput } from "./orchestrator.js";

export const DEFAULT_HOST_PORT = 41920;
const MAX_BODY_BYTES = 512 * 1024;

function writeJson(res: http.ServerResponse, status: number, payload: unknown): void {
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
  });
  res.end(JSON.stringify(payload));
}

async function readJsonBody(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of req) {
    const buf = chunk as Buffer;
    bytes += buf.byteLength;
    if (bytes > MAX_BODY_BYTES) throw new Error("Request body exceeds 512 KiB.");
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  if (!raw) return {};
  const parsed = JSON.parse(raw);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Expected a JSON object.");
  }
  return parsed as Record<string, unknown>;
}

export async function startLocalMcpHost(options: {
  port?: number;
  ollamaUrl?: string;
  specs?: McpServerSpec[];
} = {}) {
  const port = options.port ?? Number(process.env.CONTROLWARD_MCP_HOST_PORT || DEFAULT_HOST_PORT);
  const ollama = new OllamaClient(options.ollamaUrl);
  const pool = new LocalMcpPool(options.specs);
  await pool.connectAll();

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || "/", `http://127.0.0.1:${port}`);
      const route = `${req.method} ${url.pathname}`;

      if (route === "GET /v1/health") {
        const tags = await ollama.listModels();
        const servers = pool.getStatuses();
        const tools = pool.listTools();
        writeJson(res, 200, {
          ok: true,
          service: "controlward-local-mcp-host",
          bind: `127.0.0.1:${port}`,
          ollama: {
            url: ollama.baseUrl,
            reachable: tags.reachable,
            error: tags.error ?? null,
            models: tags.models.map((m) => m.name),
            recommended: {
              reasoning: PRIMARY_TOOL_MODEL,
              fast: FAST_LOCAL_MODEL,
            },
          },
          mcpServers: servers,
          totalTools: tools.length,
        });
        return;
      }

      if (route === "GET /v1/models") {
        const tags = await ollama.listModels();
        writeJson(res, tags.reachable ? 200 : 503, {
          reachable: tags.reachable,
          error: tags.error ?? null,
          recommended: { reasoning: PRIMARY_TOOL_MODEL, fast: FAST_LOCAL_MODEL },
          models: tags.models,
        });
        return;
      }

      if (route === "GET /v1/tools") {
        const serverFilter = url.searchParams.get("server") || undefined;
        const tools = pool.listTools(serverFilter ? [serverFilter] : undefined);
        writeJson(res, 200, { count: tools.length, tools });
        return;
      }

      if (route === "POST /v1/tools/call") {
        const body = await readJsonBody(req);
        const tool = typeof body.tool === "string" ? body.tool : "";
        const args =
          body.arguments && typeof body.arguments === "object" && !Array.isArray(body.arguments)
            ? (body.arguments as Record<string, unknown>)
            : {};
        if (!tool) {
          writeJson(res, 400, { error: "Missing 'tool' field." });
          return;
        }
        const allowCommit = body.ownerApprovedCommit === true;
        const outcome = await pool.callTool(tool, args, { allowCommit });
        writeJson(res, outcome.ok ? 200 : 422, outcome);
        return;
      }

      if (route === "POST /v1/chat") {
        const body = await readJsonBody(req);
        const prompt = typeof body.prompt === "string" ? body.prompt : "";
        if (!prompt.trim()) {
          writeJson(res, 400, { error: "Missing non-empty 'prompt' field." });
          return;
        }
        const input: ChatTurnInput = {
          prompt,
          model: typeof body.model === "string" ? body.model : undefined,
          history: Array.isArray(body.history)
            ? (body.history as Array<{ role: "user" | "assistant"; content: string }>)
            : undefined,
          enabledServers: Array.isArray(body.enabledServers)
            ? body.enabledServers.filter((s): s is string => typeof s === "string")
            : undefined,
          maxSteps: typeof body.maxSteps === "number" ? body.maxSteps : undefined,
          think: typeof body.think === "boolean" ? body.think : undefined,
        };
        const result = await runLocalOrchestration(ollama, pool, input);
        writeJson(res, 200, result);
        return;
      }

      writeJson(res, 404, { error: "not_found" });
    } catch (err) {
      writeJson(res, 500, { error: err instanceof Error ? err.message : String(err) });
    }
  });

  await new Promise<void>((resolve) => server.listen(port, "127.0.0.1", () => resolve()));
  const boundPort = (server.address() as { port: number }).port;

  return {
    port: boundPort,
    url: `http://127.0.0.1:${boundPort}`,
    pool,
    ollama,
    close: async () => {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await pool.closeAll();
    },
  };
}

// Direct CLI daemon execution
if (import.meta.url === `file://${process.argv[1]}`) {
  startLocalMcpHost()
    .then((host) => {
      const statuses = host.pool.getStatuses();
      console.log(`ControlWard Local MCP Host listening on ${host.url}`);
      for (const s of statuses) {
        console.log(`  - ${s.name}: ${s.connected ? `${s.toolCount} tools` : `ERROR (${s.error})`}`);
      }
      const shutdown = () => {
        host.close().finally(() => process.exit(0));
      };
      process.on("SIGINT", shutdown);
      process.on("SIGTERM", shutdown);
    })
    .catch((err) => {
      console.error("Failed to start ControlWard Local MCP Host:", err);
      process.exit(1);
    });
}
