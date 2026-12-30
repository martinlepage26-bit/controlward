import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

/**
 * Stage-Then-Commit engine for outbound / destructive MCP actions
 * (mail_reply, mail_send, mail_forward, mail_trash, mail_archive, resend_send).
 *
 * Action tools ONLY stage and return an action_id + preview.
 * A single commit tool (`mail_commit` / `resend_commit`) executes the staged action
 * after explicit human approval at the agent runtime's permission boundary.
 */

export interface StagedAction<TPayload = Record<string, unknown>> {
  action_id: string;
  kind: string;
  preview: string;
  payload: TPayload;
  created_at: string;
  expires_at: string;
  status: "staged" | "committed" | "cancelled" | "expired";
}

export interface StageAuditEvent {
  timestamp: string;
  event: "staged" | "committed" | "cancelled" | "rejected";
  action_id: string;
  kind: string;
  preview?: string;
  reason?: string;
}

export class StageThenCommitStore<TPayload = Record<string, unknown>> {
  private readonly items = new Map<string, StagedAction<TPayload>>();
  private readonly ttlMs: number;
  private readonly auditLogPath?: string;

  constructor(options: { ttlMs?: number; auditLogPath?: string } = {}) {
    this.ttlMs = options.ttlMs ?? 5 * 60 * 1000; // 5 minutes
    this.auditLogPath = options.auditLogPath;
  }

  stage(kind: string, preview: string, payload: TPayload): StagedAction<TPayload> {
    this.pruneExpired();
    const now = Date.now();
    const action: StagedAction<TPayload> = {
      action_id: `stg_${crypto.randomBytes(8).toString("hex")}`,
      kind,
      preview,
      payload,
      created_at: new Date(now).toISOString(),
      expires_at: new Date(now + this.ttlMs).toISOString(),
      status: "staged",
    };
    this.items.set(action.action_id, action);
    this.logAudit({ timestamp: action.created_at, event: "staged", action_id: action.action_id, kind, preview });
    return action;
  }

  /**
   * Atomically consumes a staged action for single-use execution.
   * Rejects missing, already-consumed, cancelled, or expired action IDs.
   */
  consume(actionId: string): StagedAction<TPayload> {
    this.pruneExpired();
    const item = this.items.get(actionId);
    if (!item) {
      this.logAudit({
        timestamp: new Date().toISOString(),
        event: "rejected",
        action_id: actionId,
        kind: "unknown",
        reason: "not_found_or_expired",
      });
      throw new Error(`Staged action '${actionId}' not found or expired.`);
    }
    if (item.status !== "staged") {
      this.logAudit({
        timestamp: new Date().toISOString(),
        event: "rejected",
        action_id: actionId,
        kind: item.kind,
        reason: `invalid_status:${item.status}`,
      });
      throw new Error(`Staged action '${actionId}' cannot be committed (status: ${item.status}).`);
    }
    if (Date.now() > Date.parse(item.expires_at)) {
      item.status = "expired";
      this.items.delete(actionId);
      this.logAudit({
        timestamp: new Date().toISOString(),
        event: "rejected",
        action_id: actionId,
        kind: item.kind,
        reason: "expired",
      });
      throw new Error(`Staged action '${actionId}' has expired.`);
    }

    item.status = "committed";
    this.items.delete(actionId);
    this.logAudit({
      timestamp: new Date().toISOString(),
      event: "committed",
      action_id: item.action_id,
      kind: item.kind,
      preview: item.preview,
    });
    return item;
  }

  cancel(actionId: string): boolean {
    const item = this.items.get(actionId);
    if (!item) return false;
    item.status = "cancelled";
    this.items.delete(actionId);
    this.logAudit({
      timestamp: new Date().toISOString(),
      event: "cancelled",
      action_id: item.action_id,
      kind: item.kind,
    });
    return true;
  }

  listPending(): Omit<StagedAction<TPayload>, "payload">[] {
    this.pruneExpired();
    return [...this.items.values()].map(({ payload: _p, ...rest }) => rest);
  }

  private pruneExpired(): void {
    const now = Date.now();
    for (const [id, item] of this.items.entries()) {
      if (now > Date.parse(item.expires_at)) {
        item.status = "expired";
        this.items.delete(id);
      }
    }
  }

  private logAudit(entry: StageAuditEvent): void {
    if (!this.auditLogPath) return;
    fs.mkdirSync(path.dirname(this.auditLogPath), { recursive: true });
    fs.appendFileSync(this.auditLogPath, JSON.stringify(entry) + "\n", { mode: 0o600 });
  }
}
