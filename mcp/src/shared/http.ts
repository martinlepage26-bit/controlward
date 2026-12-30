/**
 * Safe HTTP JSON client for ControlWard MCP servers.
 * Never logs or returns Authorization headers or bearer tokens.
 */

export interface HttpResponse<T = unknown> {
  ok: boolean;
  status: number;
  data: T | null;
  rawText?: string;
  error?: string;
}

export interface HttpRequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  token?: string;
  headers?: Record<string, string>;
  body?: unknown;
  timeoutMs?: number;
}

export function trimTrailingSlash(url: string): string {
  return url.replace(/\/+$/, "");
}

export async function requestJson<T = unknown>(
  url: string,
  options: HttpRequestOptions = {}
): Promise<HttpResponse<T>> {
  const { method = "GET", token, headers = {}, body, timeoutMs = 15_000 } = options;

  const finalHeaders: Record<string, string> = {
    accept: "application/json",
    ...headers,
  };
  if (token) {
    finalHeaders["authorization"] = `Bearer ${token}`;
  }
  let serializedBody: string | undefined;
  if (body !== undefined) {
    finalHeaders["content-type"] = finalHeaders["content-type"] ?? "application/json";
    serializedBody = typeof body === "string" ? body : JSON.stringify(body);
  }

  try {
    const res = await fetch(url, {
      method,
      headers: finalHeaders,
      body: serializedBody,
      signal: AbortSignal.timeout(timeoutMs),
    });

    const text = await res.text();
    let parsed: T | null = null;
    if (text.length > 0) {
      try {
        parsed = JSON.parse(text) as T;
      } catch {
        parsed = null;
      }
    }

    if (!res.ok) {
      const msg =
        (parsed && typeof parsed === "object" && "error" in parsed && typeof (parsed as { error?: unknown }).error === "string"
          ? (parsed as { error: string }).error
          : undefined) ||
        `HTTP ${res.status} ${res.statusText}`;
      return { ok: false, status: res.status, data: parsed, rawText: parsed ? undefined : text.slice(0, 500), error: msg };
    }

    return { ok: true, status: res.status, data: parsed, rawText: parsed ? undefined : text };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, status: 0, data: null, error: `Network error: ${message}` };
  }
}

export function formatToolResult(payload: unknown, isError = false) {
  return {
    isError,
    content: [
      {
        type: "text" as const,
        text: typeof payload === "string" ? payload : JSON.stringify(payload, null, 2),
      },
    ],
  };
}
