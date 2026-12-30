import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { resolveConfinedPath } from "../../shared/paths.js";

export const AUDIT_LOG_RELATIVE_PATH = "_AUDIT/mcp-writes.jsonl";

const PROTECTED_PREFIXES = [
  ".git/",
  ".graph_store/",
  ".vector_store/",
  "_AUDIT/mcp-writes.jsonl",
];

export interface VaultAuditEntry {
  timestamp: string;
  agent: string;
  action: "create" | "edit" | "append";
  target: string;
  source: string;
  user_requested: boolean;
  sha256_before: string | null;
  sha256_after: string;
  bytes_before: number;
  bytes_after: number;
  diff: string;
}

function sha256(text: string): string {
  return crypto.createHash("sha256").update(text, "utf8").digest("hex");
}

function assertWritableTarget(relativePath: string): void {
  const normalized = relativePath.replace(/\\/g, "/").replace(/^\/+/, "");
  if (!normalized || normalized === ".") {
    throw new Error("Target path must point to a file, not the vault root.");
  }
  for (const prefix of PROTECTED_PREFIXES) {
    if (normalized === prefix || normalized.startsWith(prefix)) {
      throw new Error(`Refused: '${normalized}' is protected and cannot be modified via MCP.`);
    }
  }
}

function buildCompactDiff(action: "create" | "edit" | "append", before: string | null, after: string, appended?: string): string {
  const MAX_DIFF_CHARS = 8_000;
  if (action === "create") {
    return after.length <= MAX_DIFF_CHARS ? after : `${after.slice(0, MAX_DIFF_CHARS)}\n...[truncated ${after.length - MAX_DIFF_CHARS} chars]`;
  }
  if (action === "append" && appended !== undefined) {
    const chunk = appended.split("\n").map((l) => `+ ${l}`).join("\n");
    return chunk.length <= MAX_DIFF_CHARS ? chunk : `${chunk.slice(0, MAX_DIFF_CHARS)}\n...[truncated]`;
  }

  // Line-level summary diff for edits
  const oldLines = (before ?? "").split("\n");
  const newLines = after.split("\n");
  const lines: string[] = [];
  const maxLen = Math.max(oldLines.length, newLines.length);
  for (let i = 0; i < maxLen; i += 1) {
    const o = oldLines[i];
    const n = newLines[i];
    if (o !== n) {
      if (o !== undefined) lines.push(`- L${i + 1}: ${o}`);
      if (n !== undefined) lines.push(`+ L${i + 1}: ${n}`);
    }
    if (lines.join("\n").length > MAX_DIFF_CHARS) {
      lines.push("...[diff truncated]");
      break;
    }
  }
  return lines.join("\n") || "(no textual change)";
}

function atomicWriteFile(filePath: string, content: string): void {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = path.join(dir, `.mcp-tmp-${process.pid}-${crypto.randomBytes(6).toString("hex")}`);
  fs.writeFileSync(tmpPath, content, { encoding: "utf8", mode: 0o644 });
  fs.renameSync(tmpPath, filePath);
}

function appendAuditEntry(vaultRoot: string, entry: VaultAuditEntry): string {
  const { absolutePath } = resolveConfinedPath(vaultRoot, AUDIT_LOG_RELATIVE_PATH);
  fs.mkdirSync(path.dirname(absolutePath), { recursive: true });
  fs.appendFileSync(absolutePath, JSON.stringify(entry) + "\n", { encoding: "utf8", mode: 0o644 });
  return absolutePath;
}

export function auditedVaultWrite(
  vaultRoot: string,
  params: {
    target: string;
    content: string;
    source: string;
    user_requested: boolean;
    agent?: string;
    overwrite?: boolean;
  }
): { entry: VaultAuditEntry; absolutePath: string; auditLogPath: string } {
  const { absolutePath, relativePath } = resolveConfinedPath(vaultRoot, params.target);
  assertWritableTarget(relativePath);

  const exists = fs.existsSync(absolutePath);
  if (exists && params.overwrite === false) {
    throw new Error(`Target already exists and overwrite=false: ${relativePath}`);
  }

  const before = exists ? fs.readFileSync(absolutePath, "utf8") : null;
  const action: "create" | "edit" = exists ? "edit" : "create";
  atomicWriteFile(absolutePath, params.content);

  const entry: VaultAuditEntry = {
    timestamp: new Date().toISOString(),
    agent: params.agent || process.env.EMERAULD_AGENT_ID || "mcp-agent",
    action,
    target: relativePath,
    source: params.source,
    user_requested: params.user_requested,
    sha256_before: before !== null ? sha256(before) : null,
    sha256_after: sha256(params.content),
    bytes_before: before !== null ? Buffer.byteLength(before, "utf8") : 0,
    bytes_after: Buffer.byteLength(params.content, "utf8"),
    diff: buildCompactDiff(action, before, params.content),
  };

  const auditLogPath = appendAuditEntry(vaultRoot, entry);
  return { entry, absolutePath, auditLogPath };
}

export function auditedVaultAppend(
  vaultRoot: string,
  params: {
    target: string;
    content: string;
    source: string;
    user_requested: boolean;
    agent?: string;
    ensure_newline?: boolean;
  }
): { entry: VaultAuditEntry; absolutePath: string; auditLogPath: string } {
  const { absolutePath, relativePath } = resolveConfinedPath(vaultRoot, params.target);
  assertWritableTarget(relativePath);

  const exists = fs.existsSync(absolutePath);
  const before = exists ? fs.readFileSync(absolutePath, "utf8") : "";
  const separator =
    params.ensure_newline !== false && before.length > 0 && !before.endsWith("\n") ? "\n" : "";
  const after = `${before}${separator}${params.content}`;

  atomicWriteFile(absolutePath, after);

  const entry: VaultAuditEntry = {
    timestamp: new Date().toISOString(),
    agent: params.agent || process.env.EMERAULD_AGENT_ID || "mcp-agent",
    action: exists ? "append" : "create",
    target: relativePath,
    source: params.source,
    user_requested: params.user_requested,
    sha256_before: exists ? sha256(before) : null,
    sha256_after: sha256(after),
    bytes_before: exists ? Buffer.byteLength(before, "utf8") : 0,
    bytes_after: Buffer.byteLength(after, "utf8"),
    diff: buildCompactDiff(exists ? "append" : "create", exists ? before : null, after, params.content),
  };

  const auditLogPath = appendAuditEntry(vaultRoot, entry);
  return { entry, absolutePath, auditLogPath };
}

export function readVaultAuditLog(
  vaultRoot: string,
  options: { limit?: number; target?: string; agent?: string } = {}
): { auditLogPath: string; total: number; entries: VaultAuditEntry[] } {
  const { absolutePath } = resolveConfinedPath(vaultRoot, AUDIT_LOG_RELATIVE_PATH);
  if (!fs.existsSync(absolutePath)) {
    return { auditLogPath: absolutePath, total: 0, entries: [] };
  }

  const lines = fs
    .readFileSync(absolutePath, "utf8")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  const parsed: VaultAuditEntry[] = [];
  for (const line of lines) {
    try {
      parsed.push(JSON.parse(line) as VaultAuditEntry);
    } catch {
      // Ignore malformed lines rather than breaking inspection
    }
  }

  let filtered = parsed;
  if (options.target) {
    const t = options.target.toLowerCase();
    filtered = filtered.filter((e) => e.target.toLowerCase().includes(t));
  }
  if (options.agent) {
    const a = options.agent.toLowerCase();
    filtered = filtered.filter((e) => e.agent.toLowerCase().includes(a));
  }

  const limit = Math.min(200, Math.max(1, options.limit ?? 50));
  return {
    auditLogPath: absolutePath,
    total: filtered.length,
    entries: filtered.slice(-limit).reverse(),
  };
}
