import fs from "node:fs";
import { expandHome } from "../../shared/paths.js";

export const DEFAULT_WORKSPACE_PATH =
  "~/Library/Containers/com.pharos.contextward/Data/Library/Application Support/Contextward/workspace.json";

export const WORKSPACE_COLLECTIONS = [
  "leads",
  "contacts",
  "companies",
  "opportunities",
  "tasks",
  "notes",
  "signals",
  "exposureFindings",
  "automationRules",
  "savedViews",
  "resendDispatches",
] as const;

export type WorkspaceCollection = (typeof WORKSPACE_COLLECTIONS)[number];

export interface WorkspaceData {
  business?: Record<string, unknown>;
  connectorEndpoints?: Record<string, unknown>;
  connectorHealth?: Record<string, unknown>;
  autoPilotEnabled?: boolean;
  autoPullLeads?: boolean;
  leadInboxCursor?: number;
  leadInboxEpoch?: string;
  lastSecurityReview?: string;
  activity?: Array<Record<string, unknown>>;
  controlWard?: Record<string, unknown>;
  [key: string]: unknown;
}

export function resolveWorkspacePath(): string {
  return expandHome(process.env.CONTROLWARD_WORKSPACE_PATH || DEFAULT_WORKSPACE_PATH);
}

export function loadWorkspace(workspacePath = resolveWorkspacePath()): WorkspaceData {
  if (!fs.existsSync(workspacePath)) {
    throw new Error(`ControlWard workspace not found at: ${workspacePath}`);
  }
  const raw = fs.readFileSync(workspacePath, "utf8");
  return JSON.parse(raw) as WorkspaceData;
}

export function getWorkspaceSummary(workspacePath = resolveWorkspacePath()) {
  const ws = loadWorkspace(workspacePath);
  const stat = fs.statSync(workspacePath);

  const counts: Record<string, number> = {};
  for (const col of WORKSPACE_COLLECTIONS) {
    const arr = ws[col];
    counts[col] = Array.isArray(arr) ? arr.length : 0;
  }
  counts.activity = Array.isArray(ws.activity) ? ws.activity.length : 0;
  counts.syncJobs = Array.isArray(ws.syncJobs) ? ws.syncJobs.length : 0;

  const tasks = Array.isArray(ws.tasks) ? (ws.tasks as Array<Record<string, unknown>>) : [];
  const openTasks = tasks.filter((t) => String(t.status ?? "").toLowerCase() !== "completed").length;

  const findings = Array.isArray(ws.exposureFindings) ? (ws.exposureFindings as Array<Record<string, unknown>>) : [];
  const unresolvedFindings = findings.filter((f) => f.resolved !== true).length;

  const cw = (ws.controlWard && typeof ws.controlWard === "object" ? ws.controlWard : {}) as Record<string, unknown>;
  const mail = cw.mail && typeof cw.mail === "object" ? (cw.mail as Record<string, unknown>) : {};

  return {
    workspacePath,
    lastModified: stat.mtime.toISOString(),
    sizeBytes: stat.size,
    business: ws.business ?? null,
    counts,
    highlights: {
      openTasks,
      unresolvedExposureFindings: unresolvedFindings,
      projectLinks: Array.isArray(cw.projectLinks) ? cw.projectLinks.length : 0,
      captures: Array.isArray(cw.captures) ? cw.captures.length : 0,
      mailMessages: Array.isArray(mail.messages) ? mail.messages.length : 0,
    },
    connectorEndpoints: ws.connectorEndpoints ?? {},
    connectorHealth: ws.connectorHealth ?? {},
    autoPilotEnabled: ws.autoPilotEnabled ?? false,
    autoPullLeads: ws.autoPullLeads ?? false,
    leadInboxCursor: ws.leadInboxCursor ?? null,
    lastSecurityReview: ws.lastSecurityReview ?? null,
  };
}

export function readWorkspaceCollection(
  collection: WorkspaceCollection | "controlWard",
  options: {
    workspacePath?: string;
    status?: string;
    severity?: string;
    resolved?: boolean;
    limit?: number;
    offset?: number;
  } = {}
) {
  const ws = loadWorkspace(options.workspacePath);
  if (collection === "controlWard") {
    return { collection, data: ws.controlWard ?? {} };
  }

  const raw = Array.isArray(ws[collection]) ? (ws[collection] as Array<Record<string, unknown>>) : [];
  let filtered = raw;

  if (options.status) {
    const wanted = options.status.toLowerCase();
    filtered = filtered.filter((r) => String(r.status ?? r.stage ?? r.state ?? "").toLowerCase() === wanted);
  }
  if (options.severity) {
    const wanted = options.severity.toLowerCase();
    filtered = filtered.filter((r) => String(r.severity ?? r.priority ?? "").toLowerCase() === wanted);
  }
  if (options.resolved !== undefined) {
    filtered = filtered.filter((r) => Boolean(r.resolved) === options.resolved);
  }

  const offset = Math.max(0, options.offset ?? 0);
  const limit = Math.min(200, Math.max(1, options.limit ?? 50));
  const items = filtered.slice(offset, offset + limit);

  return {
    collection,
    totalInCollection: raw.length,
    totalMatched: filtered.length,
    offset,
    limit,
    hasMore: offset + items.length < filtered.length,
    items,
  };
}

export function searchWorkspace(
  query: string,
  options: {
    workspacePath?: string;
    collections?: WorkspaceCollection[];
    limit?: number;
  } = {}
) {
  const q = query.trim().toLowerCase();
  if (!q) throw new Error("Search query must be non-empty.");

  const ws = loadWorkspace(options.workspacePath);
  const targets = options.collections?.length ? options.collections : [...WORKSPACE_COLLECTIONS];
  const limit = Math.min(100, Math.max(1, options.limit ?? 25));

  const matches: Array<{ collection: WorkspaceCollection; id: unknown; label: string; record: Record<string, unknown> }> = [];

  for (const col of targets) {
    const rows = Array.isArray(ws[col]) ? (ws[col] as Array<Record<string, unknown>>) : [];
    for (const row of rows) {
      const serialized = JSON.stringify(row).toLowerCase();
      if (serialized.includes(q)) {
        const label = String(
          row.name ?? row.title ?? row.subject ?? row.email ?? ([row.firstName, row.lastName].filter(Boolean).join(" ") || row.id || "")
        );
        matches.push({ collection: col, id: row.id ?? null, label, record: row });
        if (matches.length >= limit) {
          return { query, limit, truncated: true, count: matches.length, matches };
        }
      }
    }
  }

  return { query, limit, truncated: false, count: matches.length, matches };
}

export function readActivityLog(
  options: {
    workspacePath?: string;
    kind?: string;
    query?: string;
    limit?: number;
  } = {}
) {
  const ws = loadWorkspace(options.workspacePath);
  const raw = Array.isArray(ws.activity) ? ws.activity : [];
  let filtered = raw;

  if (options.kind) {
    const wanted = options.kind.toLowerCase();
    filtered = filtered.filter((e) => String(e.kind ?? "").toLowerCase() === wanted);
  }
  if (options.query) {
    const q = options.query.toLowerCase();
    filtered = filtered.filter((e) => JSON.stringify(e).toLowerCase().includes(q));
  }

  // Sort most recent first when createdAt exists
  const sorted = [...filtered].sort((a, b) => String(b.createdAt ?? "").localeCompare(String(a.createdAt ?? "")));
  const limit = Math.min(200, Math.max(1, options.limit ?? 50));

  return {
    total: raw.length,
    matched: filtered.length,
    limit,
    entries: sorted.slice(0, limit),
  };
}
