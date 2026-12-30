import crypto from "node:crypto";
import { requestJson, trimTrailingSlash, type HttpResponse } from "../../shared/http.js";

export interface ControlWardEdgeConfig {
  baseUrl: string;
  pharosApiKey?: string;
  leadgenPushKey?: string;
  intakeKey?: string;
}

export function loadEdgeConfig(): ControlWardEdgeConfig {
  return {
    baseUrl: trimTrailingSlash(
      process.env.CONTROLWARD_API_URL || "https://pharos-contextward-api.ml-c38.workers.dev"
    ),
    pharosApiKey: process.env.PHAROS_API_KEY?.trim() || undefined,
    leadgenPushKey: process.env.LEADGEN_PUSH_KEY?.trim() || undefined,
    intakeKey: process.env.INTAKE_KEY?.trim() || undefined,
  };
}

function missingKey(envName: string, route: string): HttpResponse {
  return {
    ok: false,
    status: 401,
    data: null,
    error: `Missing ${envName} environment variable required for ${route}. Configure it in your MCP server env.`,
  };
}

export class ControlWardEdgeClient {
  constructor(private readonly cfg: ControlWardEdgeConfig) {}

  health() {
    return requestJson(`${this.cfg.baseUrl}/v1/health`);
  }

  authCheck() {
    if (!this.cfg.pharosApiKey) return Promise.resolve(missingKey("PHAROS_API_KEY", "GET /v1/auth/check"));
    return requestJson(`${this.cfg.baseUrl}/v1/auth/check`, { token: this.cfg.pharosApiKey });
  }

  listLeads(params: { since?: number; limit?: number } = {}) {
    if (!this.cfg.pharosApiKey) return Promise.resolve(missingKey("PHAROS_API_KEY", "GET /v1/leads"));
    const qs = new URLSearchParams();
    if (params.since !== undefined) qs.set("since", String(params.since));
    if (params.limit !== undefined) qs.set("limit", String(params.limit));
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return requestJson(`${this.cfg.baseUrl}/v1/leads${suffix}`, { token: this.cfg.pharosApiKey });
  }

  ackLeads(acks: Array<{ source_id: string; seq: number }>) {
    if (!this.cfg.pharosApiKey) return Promise.resolve(missingKey("PHAROS_API_KEY", "POST /v1/leads/ack"));
    return requestJson(`${this.cfg.baseUrl}/v1/leads/ack`, {
      method: "POST",
      token: this.cfg.pharosApiKey,
      body: { acks },
    });
  }

  pushLeads(packet: { leads: unknown[]; retract?: string[] }) {
    if (!this.cfg.leadgenPushKey) return Promise.resolve(missingKey("LEADGEN_PUSH_KEY", "POST /v1/leads/push"));
    return requestJson(`${this.cfg.baseUrl}/v1/leads/push`, {
      method: "POST",
      token: this.cfg.leadgenPushKey,
      body: {
        schema_version: "leadgen.push.v1",
        leads: packet.leads,
        ...(packet.retract?.length ? { retract: packet.retract } : {}),
      },
    });
  }

  exchangePush(payload: Record<string, unknown>, idempotencyKey?: string) {
    if (!this.cfg.pharosApiKey) return Promise.resolve(missingKey("PHAROS_API_KEY", "POST /v1/exchange/push"));
    const key = idempotencyKey?.trim() || `mcp_${crypto.randomUUID()}`;
    return requestJson(`${this.cfg.baseUrl}/v1/exchange/push`, {
      method: "POST",
      token: this.cfg.pharosApiKey,
      headers: { "idempotency-key": key },
      body: { schemaVersion: "contextward.exchange.v1", ...payload },
    });
  }

  listIntake(id?: string) {
    if (!this.cfg.pharosApiKey) return Promise.resolve(missingKey("PHAROS_API_KEY", "GET /v1/intake"));
    const suffix = id ? `?id=${encodeURIComponent(id)}` : "";
    return requestJson(`${this.cfg.baseUrl}/v1/intake${suffix}`, { token: this.cfg.pharosApiKey });
  }

  submitIntake(input: {
    name: string;
    email: string;
    company?: string;
    interest?: string;
    source?: string;
    note?: string;
    test?: boolean;
  }) {
    if (!this.cfg.intakeKey) return Promise.resolve(missingKey("INTAKE_KEY", "POST /v1/intake"));
    return requestJson(`${this.cfg.baseUrl}/v1/intake`, {
      method: "POST",
      token: this.cfg.intakeKey,
      body: input,
    });
  }
}
