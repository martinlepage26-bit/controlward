/**
 * Native local Ollama client for ControlWard.
 * Talks exclusively to loopback Ollama (default http://127.0.0.1:11434) using
 * native tool-calling with Qwen (default qwen3.8:27b) and bounded context for
 * 24 GB Apple Silicon unified memory.
 */

export const DEFAULT_OLLAMA_URL = "http://127.0.0.1:11434";
export const PRIMARY_TOOL_MODEL = process.env.CONTROLWARD_OLLAMA_MODEL?.trim() || "qwen3.8:27b";
export const DEFAULT_NUM_CTX = Number(process.env.OLLAMA_NUM_CTX || 8192);

export interface OllamaModelInfo {
  name: string;
  size: number;
  modified_at?: string;
  details?: {
    family?: string;
    parameter_size?: string;
    quantization_level?: string;
  };
}

export interface OllamaToolDefinition {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

export interface OllamaToolCall {
  function: {
    name: string;
    arguments: Record<string, unknown> | string;
  };
}

export interface OllamaChatMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string;
  thinking?: string;
  tool_calls?: OllamaToolCall[];
  tool_name?: string;
}

export interface OllamaChatResponse {
  model: string;
  created_at?: string;
  message: OllamaChatMessage;
  done: boolean;
  total_duration?: number;
  eval_count?: number;
}

export function assertLoopbackUrl(rawUrl: string): string {
  const parsed = new URL(rawUrl);
  const allowed = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);
  if (!allowed.has(parsed.hostname.toLowerCase())) {
    throw new Error(`Refused non-loopback Ollama URL: ${parsed.hostname}. ControlWard local AI stays on-device.`);
  }
  return rawUrl.replace(/\/+$/, "");
}

export class OllamaClient {
  readonly baseUrl: string;

  constructor(baseUrl = process.env.OLLAMA_URL || DEFAULT_OLLAMA_URL) {
    this.baseUrl = assertLoopbackUrl(baseUrl);
  }

  async listModels(): Promise<{ reachable: boolean; models: OllamaModelInfo[]; error?: string }> {
    try {
      const res = await fetch(`${this.baseUrl}/api/tags`, { signal: AbortSignal.timeout(5_000) });
      if (!res.ok) {
        return { reachable: false, models: [], error: `Ollama HTTP ${res.status}` };
      }
      const data = (await res.json()) as { models?: OllamaModelInfo[] };
      return { reachable: true, models: data.models ?? [] };
    } catch (err) {
      return {
        reachable: false,
        models: [],
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  /**
   * Resolves a requested model or 'auto' against installed local Ollama models.
   * Prefers PRIMARY_TOOL_MODEL (qwen3.8:27b), then any other installed Qwen chat model,
   * then any non-embedding chat model.
   */
  resolveModel(requested: string | undefined, installed: OllamaModelInfo[], _hasTools: boolean): string {
    const names = new Set(installed.map((m) => m.name));
    if (requested && requested !== "auto") {
      return requested;
    }
    if (names.has(PRIMARY_TOOL_MODEL)) return PRIMARY_TOOL_MODEL;
    const anyQwen = installed.find((m) => m.name.toLowerCase().includes("qwen") && !m.name.toLowerCase().includes("embed"));
    if (anyQwen) return anyQwen.name;
    const firstChat = installed.find((m) => !m.name.toLowerCase().includes("embed"));
    return firstChat?.name || PRIMARY_TOOL_MODEL;
  }

  async chat(params: {
    model: string;
    messages: OllamaChatMessage[];
    tools?: OllamaToolDefinition[];
    temperature?: number;
    think?: boolean;
    numCtx?: number;
    timeoutMs?: number;
  }): Promise<OllamaChatResponse> {
    const defaultThink = process.env.OLLAMA_THINK === "true";
    const body: Record<string, unknown> = {
      model: params.model,
      messages: params.messages,
      stream: false,
      think: params.think ?? defaultThink,
      options: {
        temperature: params.temperature ?? 0.2,
        num_ctx: params.numCtx ?? DEFAULT_NUM_CTX,
      },
    };
    if (params.tools && params.tools.length > 0) {
      body.tools = params.tools;
    }

    const res = await fetch(`${this.baseUrl}/api/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(params.timeoutMs ?? 300_000),
    });

    const text = await res.text();
    if (!res.ok) {
      throw new Error(`Ollama /api/chat failed (${res.status}): ${text.slice(0, 400)}`);
    }
    return JSON.parse(text) as OllamaChatResponse;
  }
}
