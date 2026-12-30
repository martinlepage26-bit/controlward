import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import type { OllamaToolDefinition } from "./ollama.js";

export interface McpServerSpec {
  name: string;
  scriptPath: string;
  env?: Record<string, string>;
}

export interface ConnectedTool {
  server: string;
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export interface ServerStatus {
  name: string;
  connected: boolean;
  toolCount: number;
  error?: string;
}

const MCP_DIST_ROOT = path.resolve(import.meta.dirname, "..", "servers");

export function defaultServerSpecs(agentLabel = "controlward-local-host"): McpServerSpec[] {
  return [
    {
      name: "controlward",
      scriptPath: path.join(MCP_DIST_ROOT, "controlward", "index.js"),
    },
    {
      name: "project-control",
      scriptPath: path.join(MCP_DIST_ROOT, "project-control", "index.js"),
    },
    {
      name: "emerauld",
      scriptPath: path.join(MCP_DIST_ROOT, "emerauld", "index.js"),
      env: {
        EMERAULD_AGENT_ID: process.env.EMERAULD_AGENT_ID || agentLabel,
      },
    },
  ];
}

/**
 * Manages live stdio connections to all local ControlWard MCP servers.
 * Enforces the Stage-Then-Commit boundary: tools ending in `_commit` cannot be
 * auto-executed by the LLM loop and require explicit owner approval.
 */
export class LocalMcpPool {
  private readonly clients = new Map<string, { client: Client; transport: StdioClientTransport }>();
  private readonly toolMap = new Map<string, ConnectedTool>();
  private readonly statuses = new Map<string, ServerStatus>();

  constructor(private readonly specs: McpServerSpec[] = defaultServerSpecs()) {}

  async connectAll(): Promise<ServerStatus[]> {
    const results: ServerStatus[] = [];
    for (const spec of this.specs) {
      try {
        const transport = new StdioClientTransport({
          command: process.execPath,
          args: [spec.scriptPath],
          env: { ...process.env, ...(spec.env ?? {}) } as Record<string, string>,
        });
        const client = new Client({ name: "controlward-local-host", version: "0.1.0" });
        await client.connect(transport);
        const listed = await client.listTools();

        this.clients.set(spec.name, { client, transport });
        for (const tool of listed.tools) {
          this.toolMap.set(tool.name, {
            server: spec.name,
            name: tool.name,
            description: tool.description ?? "",
            inputSchema: (tool.inputSchema as Record<string, unknown>) ?? { type: "object", properties: {} },
          });
        }

        const status: ServerStatus = { name: spec.name, connected: true, toolCount: listed.tools.length };
        this.statuses.set(spec.name, status);
        results.push(status);
      } catch (err) {
        const status: ServerStatus = {
          name: spec.name,
          connected: false,
          toolCount: 0,
          error: err instanceof Error ? err.message : String(err),
        };
        this.statuses.set(spec.name, status);
        results.push(status);
      }
    }
    return results;
  }

  getStatuses(): ServerStatus[] {
    return [...this.statuses.values()];
  }

  listTools(enabledServers?: string[]): ConnectedTool[] {
    const allowed = enabledServers?.length ? new Set(enabledServers) : null;
    return [...this.toolMap.values()].filter((t) => !allowed || allowed.has(t.server));
  }

  toOllamaTools(enabledServers?: string[]): OllamaToolDefinition[] {
    return this.listTools(enabledServers)
      .filter((t) => !t.name.endsWith("_commit"))
      .map((t) => {
        // Strip JSON-schema boilerplate so tool definitions stay compact inside local num_ctx budgets.
        const { $schema: _s, additionalProperties: _a, ...compactSchema } = t.inputSchema;
        return {
          type: "function",
          function: {
            name: t.name,
            description: `[${t.server}] ${t.description.slice(0, 140)}`,
            parameters: compactSchema,
          },
        };
      });
  }

  async callTool(
    toolName: string,
    args: Record<string, unknown> = {},
    options: { allowCommit?: boolean } = {}
  ): Promise<{ server: string; ok: boolean; result: unknown }> {
    const meta = this.toolMap.get(toolName);
    if (!meta) {
      throw new Error(`Unknown MCP tool: ${toolName}`);
    }
    if (toolName.endsWith("_commit") && !options.allowCommit) {
      throw new Error(
        `Refused automatic execution of '${toolName}'. Outbound/destructive commits require explicit approval in ControlWard.`
      );
    }

    const entry = this.clients.get(meta.server);
    if (!entry) {
      throw new Error(`MCP server '${meta.server}' is not connected.`);
    }

    // Local open-weights models (Qwen, etc.) frequently emit explicit `null` for optional fields.
    const sanitizedArgs: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(args)) {
      if (v !== null && v !== undefined) sanitizedArgs[k] = v;
    }

    const res = await entry.client.callTool({ name: toolName, arguments: sanitizedArgs });
    const content = (res.content as Array<{ type: string; text?: string }>) ?? [];
    const text = content.find((c) => c.type === "text")?.text ?? "";
    let parsed: unknown = text;
    if (text) {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = text;
      }
    }

    return {
      server: meta.server,
      ok: !res.isError,
      result: parsed,
    };
  }

  async closeAll(): Promise<void> {
    for (const { transport } of this.clients.values()) {
      await transport.close().catch(() => {});
    }
    this.clients.clear();
    this.toolMap.clear();
  }
}
