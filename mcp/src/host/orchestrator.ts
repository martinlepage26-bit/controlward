import type { LocalMcpPool } from "./mcpPool.js";
import { OllamaClient, type OllamaChatMessage } from "./ollama.js";

export interface ToolTraceEntry {
  step: number;
  server: string;
  tool: string;
  arguments: Record<string, unknown>;
  ok: boolean;
  durationMs: number;
  preview: string;
}

export interface ChatTurnInput {
  prompt: string;
  model?: string;
  history?: Array<{ role: "user" | "assistant"; content: string }>;
  enabledServers?: string[];
  maxSteps?: number;
  think?: boolean;
}

export interface ChatTurnResult {
  model: string;
  reply: string;
  thinking?: string;
  toolTrace: ToolTraceEntry[];
  elapsedMs: number;
}

const SYSTEM_PROMPT = [
  "You are ControlWard's native local AI assistant running on-device via Ollama.",
  "You have direct MCP tool access to ControlWard (local CRM workspace & edge inbox), Project Control, and EMERAULD (second brain).",
  "Rules:",
  "1. Prefer calling tools over guessing. Ground every number, contact, project, or note in tool output.",
  "2. Never fabricate IDs, emails, metrics, or project commitments.",
  "3. Outbound sends, deletions, and project commitments require Martin's explicit approval — stage or propose, never pretend an action was sent.",
  "4. Keep answers concise, actionable, and clear.",
].join("\n");

function parseToolArgs(raw: Record<string, unknown> | string | undefined): Record<string, unknown> {
  if (!raw) return {};
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }
  return raw;
}

function truncateToolPayload(value: unknown, maxChars = 12_000): string {
  const serialized = typeof value === "string" ? value : JSON.stringify(value);
  if (serialized.length <= maxChars) return serialized;
  return `${serialized.slice(0, maxChars)}\n...[truncated ${serialized.length - maxChars} chars]`;
}

export async function runLocalOrchestration(
  ollama: OllamaClient,
  pool: LocalMcpPool,
  input: ChatTurnInput
): Promise<ChatTurnResult> {
  const startedAt = Date.now();
  const prompt = input.prompt.trim();
  if (!prompt) throw new Error("Prompt must be non-empty.");

  const tags = await ollama.listModels();
  if (!tags.reachable) {
    throw new Error(`Local Ollama is not reachable at ${ollama.baseUrl}: ${tags.error ?? "connection failed"}`);
  }

  const tools = pool.toOllamaTools(input.enabledServers);
  const model = ollama.resolveModel(input.model, tags.models, tools.length > 0);
  const maxSteps = Math.min(10, Math.max(1, input.maxSteps ?? 6));

  const messages: OllamaChatMessage[] = [{ role: "system", content: SYSTEM_PROMPT }];
  for (const h of (input.history ?? []).slice(-12)) {
    messages.push({ role: h.role, content: h.content });
  }
  messages.push({ role: "user", content: prompt });

  const toolTrace: ToolTraceEntry[] = [];
  let lastThinking: string | undefined;

  for (let step = 1; step <= maxSteps; step += 1) {
    const response = await ollama.chat({
      model,
      messages,
      tools: tools.length > 0 ? tools : undefined,
      think: input.think,
    });

    const msg = response.message;
    if (msg.thinking) lastThinking = msg.thinking;
    messages.push(msg);

    const calls = msg.tool_calls ?? [];
    if (calls.length === 0) {
      return {
        model,
        reply: msg.content?.trim() || "(Model returned an empty response.)",
        thinking: lastThinking,
        toolTrace,
        elapsedMs: Date.now() - startedAt,
      };
    }

    for (const call of calls) {
      const toolName = call.function?.name;
      const args = parseToolArgs(call.function?.arguments);
      const t0 = Date.now();
      try {
        const outcome = await pool.callTool(toolName, args, { allowCommit: false });
        const contentStr = truncateToolPayload(outcome.result);
        toolTrace.push({
          step,
          server: outcome.server,
          tool: toolName,
          arguments: args,
          ok: outcome.ok,
          durationMs: Date.now() - t0,
          preview: contentStr.slice(0, 260),
        });
        messages.push({
          role: "tool",
          tool_name: toolName,
          content: contentStr,
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        toolTrace.push({
          step,
          server: "host",
          tool: toolName || "unknown",
          arguments: args,
          ok: false,
          durationMs: Date.now() - t0,
          preview: message.slice(0, 260),
        });
        messages.push({
          role: "tool",
          tool_name: toolName || "unknown",
          content: JSON.stringify({ error: message }),
        });
      }
    }
  }

  // Final wrap-up call without tools if step budget was reached
  const final = await ollama.chat({ model, messages });
  return {
    model,
    reply: final.message.content?.trim() || "Completed tool steps.",
    thinking: final.message.thinking || lastThinking,
    toolTrace,
    elapsedMs: Date.now() - startedAt,
  };
}
