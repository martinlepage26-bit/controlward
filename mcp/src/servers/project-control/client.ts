import crypto from "node:crypto";
import { requestJson, trimTrailingSlash, type HttpResponse } from "../../shared/http.js";

export interface ProjectControlConfig {
  baseUrl: string;
  token?: string;
  feedToken?: string;
}

export function loadProjectControlConfig(): ProjectControlConfig {
  return {
    baseUrl: trimTrailingSlash(
      process.env.PROJECT_CONTROL_URL || "https://project-control.ml-c38.workers.dev"
    ),
    token: process.env.PROJECT_CONTROL_TOKEN?.trim() || undefined,
    feedToken: process.env.PROJECT_CONTROL_FEED_TOKEN?.trim() || undefined,
  };
}

interface JsonRpcResult {
  jsonrpc: "2.0";
  id: string | number | null;
  result?: {
    isError?: boolean;
    content?: Array<{ type: string; text?: string }>;
    [key: string]: unknown;
  };
  error?: { code: number; message: string };
}

export class ProjectControlClient {
  constructor(private readonly cfg: ProjectControlConfig) {}

  health() {
    return requestJson(`${this.cfg.baseUrl}/api/health`);
  }

  /**
   * Invokes one of the Project Control Worker's governed `/mcp` tools.
   * Respects the Worker's server-side exposure and authority rules.
   */
  async callRemoteMcpTool(name: string, args: Record<string, unknown> = {}): Promise<HttpResponse<unknown>> {
    if (!this.cfg.token) {
      return {
        ok: false,
        status: 401,
        data: null,
        error: "Missing PROJECT_CONTROL_TOKEN environment variable required for Project Control /mcp.",
      };
    }

    const res = await requestJson<JsonRpcResult>(`${this.cfg.baseUrl}/mcp`, {
      method: "POST",
      token: this.cfg.token,
      body: {
        jsonrpc: "2.0",
        id: crypto.randomUUID(),
        method: "tools/call",
        params: { name, arguments: args },
      },
    });

    if (!res.ok) return res;
    if (res.data?.error) {
      return {
        ok: false,
        status: res.status,
        data: res.data.error,
        error: res.data.error.message,
      };
    }

    const toolResult = res.data?.result;
    const text = toolResult?.content?.find((c) => c.type === "text")?.text;
    if (toolResult?.isError) {
      return { ok: false, status: res.status, data: null, error: text || "Remote Project Control tool error." };
    }

    if (text !== undefined) {
      try {
        return { ok: true, status: res.status, data: JSON.parse(text) };
      } catch {
        return { ok: true, status: res.status, data: text };
      }
    }
    return { ok: true, status: res.status, data: toolResult ?? null };
  }

  async createIntakeItem(item: {
    source: string;
    source_id: string;
    summary: string;
    link?: string;
    metadata?: Record<string, unknown>;
  }): Promise<HttpResponse<unknown>> {
    const token = this.cfg.feedToken || this.cfg.token;
    if (!token) {
      return {
        ok: false,
        status: 401,
        data: null,
        error: "Missing PROJECT_CONTROL_FEED_TOKEN or PROJECT_CONTROL_TOKEN required for POST /api/items.",
      };
    }

    const res = await requestJson<Record<string, unknown>>(`${this.cfg.baseUrl}/api/items`, {
      method: "POST",
      token,
      body: item,
    });

    // Idempotent duplicate handling (HTTP 409 retains the existing intake item)
    if (res.status === 409 && res.data && typeof res.data === "object") {
      return {
        ok: true,
        status: 409,
        data: {
          duplicate: true,
          retained: true,
          existing_id: res.data.id ?? null,
          message: res.error ?? "Item already exists and was retained.",
        },
      };
    }
    return res;
  }

  async listIntakeItems(): Promise<HttpResponse<unknown>> {
    if (!this.cfg.token) {
      return {
        ok: false,
        status: 401,
        data: null,
        error: "Missing PROJECT_CONTROL_TOKEN (owner role) required for GET /api/items.",
      };
    }
    return requestJson(`${this.cfg.baseUrl}/api/items`, { token: this.cfg.token });
  }
}
