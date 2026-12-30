import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { expandHome, resolveConfinedPath } from "../../shared/paths.js";

export const DEFAULT_VAULT_PATH = "/Users/pharos_ai/Documents/EMERAULD";

export function resolveVaultRoot(): string {
  return expandHome(process.env.EMERAULD_VAULT_PATH || DEFAULT_VAULT_PATH);
}

export function readVaultNote(
  vaultRoot: string,
  targetPath: string,
  options: { startLine?: number; endLine?: number } = {}
) {
  const { absolutePath, relativePath } = resolveConfinedPath(vaultRoot, targetPath);
  if (!fs.existsSync(absolutePath)) {
    throw new Error(`Note not found: ${relativePath}`);
  }
  const stat = fs.statSync(absolutePath);
  if (stat.isDirectory()) {
    throw new Error(`Target is a directory, not a file: ${relativePath}`);
  }

  const raw = fs.readFileSync(absolutePath, "utf8");
  const allLines = raw.split("\n");
  const start = Math.max(1, options.startLine ?? 1);
  const end = Math.min(allLines.length, options.endLine ?? Math.min(allLines.length, start + 399));
  const slice = allLines.slice(start - 1, end);

  return {
    path: relativePath,
    totalLines: allLines.length,
    startLine: start,
    endLine: end,
    truncated: end < allLines.length,
    content: slice.join("\n"),
  };
}

export function grepVault(
  vaultRoot: string,
  pattern: string,
  options: { subpath?: string; maxResults?: number; ignoreCase?: boolean } = {}
) {
  const searchBase = options.subpath
    ? resolveConfinedPath(vaultRoot, options.subpath).absolutePath
    : resolveConfinedPath(vaultRoot, ".").absolutePath;
  const maxResults = Math.min(100, Math.max(1, options.maxResults ?? 30));
  const realRoot = fs.realpathSync(expandHome(vaultRoot));

  const args = [
    "--json",
    "--max-count",
    "5",
    "--glob",
    "!*.npy",
    "--glob",
    "!.git/**",
    "--glob",
    "!.vector_store/**",
    "--glob",
    "!node_modules/**",
  ];
  if (options.ignoreCase !== false) args.push("-i");
  args.push("--", pattern, searchBase);

  try {
    const out = execFileSync("rg", args, {
      encoding: "utf8",
      maxBuffer: 4 * 1024 * 1024,
      timeout: 10_000,
    });
    const matches: Array<{ path: string; line: number; text: string }> = [];
    for (const rawLine of out.split("\n")) {
      if (!rawLine.trim()) continue;
      const evt = JSON.parse(rawLine) as {
        type: string;
        data?: { path?: { text?: string }; line_number?: number; lines?: { text?: string } };
      };
      if (evt.type === "match" && evt.data?.path?.text) {
        const rel = path.relative(realRoot, evt.data.path.text).split(path.sep).join("/");
        matches.push({
          path: rel,
          line: evt.data.line_number ?? 0,
          text: (evt.data.lines?.text ?? "").trimEnd().slice(0, 300),
        });
        if (matches.length >= maxResults) break;
      }
    }
    return { engine: "rg", pattern, count: matches.length, matches };
  } catch (err: unknown) {
    const e = err as { status?: number; code?: string };
    // rg exits with status 1 when there are zero matches
    if (e.status === 1) {
      return { engine: "rg", pattern, count: 0, matches: [] };
    }
    // Fallback if rg is missing
    if (e.code === "ENOENT") {
      return fallbackKeywordSearch(vaultRoot, pattern, maxResults);
    }
    throw err;
  }
}

function walkMarkdownFiles(dir: string, out: string[] = [], depth = 0): string[] {
  if (depth > 5 || !fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".") || entry.name === "node_modules") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkMarkdownFiles(full, out, depth + 1);
    } else if (entry.name.endsWith(".md")) {
      out.push(full);
    }
  }
  return out;
}

function fallbackKeywordSearch(vaultRoot: string, query: string, topK: number) {
  const realRoot = fs.realpathSync(expandHome(vaultRoot));
  const tokens = query
    .toLowerCase()
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);
  if (!tokens.length) return { mode: "keyword_fallback", query, count: 0, results: [] };

  const candidates = [
    ...walkMarkdownFiles(path.join(realRoot, "wiki")),
    path.join(realRoot, "session-state.md"),
    path.join(realRoot, "memory.md"),
  ].filter((p) => fs.existsSync(p));

  const scored: Array<{ path: string; score: number; snippet: string }> = [];
  for (const filePath of candidates) {
    const content = fs.readFileSync(filePath, "utf8");
    const lower = content.toLowerCase();
    const rel = path.relative(realRoot, filePath).split(path.sep).join("/");
    let score = 0;
    let firstIdx = -1;
    for (const tok of tokens) {
      if (rel.toLowerCase().includes(tok)) score += 3;
      const idx = lower.indexOf(tok);
      if (idx !== -1) {
        score += 1;
        if (firstIdx === -1 || idx < firstIdx) firstIdx = idx;
      }
    }
    if (score > 0) {
      const start = Math.max(0, firstIdx - 80);
      const snippet = content.slice(start, start + 260).replace(/\s+/g, " ").trim();
      scored.push({ path: rel, score, snippet });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return {
    mode: "keyword_fallback",
    note: "Vector store (.vector_store/embeddings.npy) not present; returned ranked keyword matches across wiki, memory.md, and session-state.md.",
    query,
    count: Math.min(topK, scored.length),
    results: scored.slice(0, topK),
  };
}

export function semanticSearchVault(vaultRoot: string, query: string, topK = 5) {
  const realRoot = fs.realpathSync(expandHome(vaultRoot));
  const scriptPath = path.join(realRoot, "scripts", "vsearch.py");
  const embedFile = path.join(realRoot, ".vector_store", "embeddings.npy");

  if (!fs.existsSync(scriptPath) || !fs.existsSync(embedFile)) {
    return fallbackKeywordSearch(vaultRoot, query, topK);
  }

  const venvPython = path.join(realRoot, ".venv", "bin", "python");
  const pythonBin = process.env.EMERAULD_PYTHON || (fs.existsSync(venvPython) ? venvPython : "python3");

  try {
    const output = execFileSync(pythonBin, [scriptPath, query, "--top", String(Math.min(20, Math.max(1, topK)))], {
      cwd: realRoot,
      encoding: "utf8",
      timeout: 20_000,
      maxBuffer: 2 * 1024 * 1024,
    });
    return { mode: "vsearch", query, topK, output: output.trim() };
  } catch (err) {
    const fallback = fallbackKeywordSearch(vaultRoot, query, topK);
    return {
      ...fallback,
      vsearchError: err instanceof Error ? err.message.slice(0, 300) : String(err),
    };
  }
}

export function queryVaultGraph(
  vaultRoot: string,
  options: { node?: string; topHubs?: number } = {}
) {
  const realRoot = fs.realpathSync(expandHome(vaultRoot));
  const graphDir = path.join(realRoot, ".graph_store");
  if (!fs.existsSync(graphDir)) {
    throw new Error(`Graph store not found at ${graphDir}`);
  }

  const summaryPath = path.join(graphDir, "summary.json");
  const summary = fs.existsSync(summaryPath) ? JSON.parse(fs.readFileSync(summaryPath, "utf8")) : null;

  if (!options.node && !options.topHubs) {
    return { summary };
  }

  const nodesPath = path.join(graphDir, "nodes.json");
  const edgesPath = path.join(graphDir, "edges.json");
  const nodes = fs.existsSync(nodesPath) ? (JSON.parse(fs.readFileSync(nodesPath, "utf8")) as unknown) : [];
  const edges = fs.existsSync(edgesPath) ? (JSON.parse(fs.readFileSync(edgesPath, "utf8")) as unknown) : [];

  const result: Record<string, unknown> = { summary };

  if (options.node && Array.isArray(nodes)) {
    const q = options.node.toLowerCase();
    const matchedNodes = (nodes as Array<Record<string, unknown>>)
      .filter((n) => JSON.stringify(n).toLowerCase().includes(q))
      .slice(0, 20);
    const ids = new Set(matchedNodes.map((n) => String(n.id ?? n.path ?? n.name ?? "")));
    const relatedEdges = Array.isArray(edges)
      ? (edges as Array<Record<string, unknown>>)
          .filter((e) => ids.has(String(e.source ?? "")) || ids.has(String(e.target ?? "")))
          .slice(0, 50)
      : [];
    result.matchedNodes = matchedNodes;
    result.relatedEdges = relatedEdges;
  }

  if (options.topHubs && Array.isArray(nodes)) {
    const sorted = [...(nodes as Array<Record<string, unknown>>)].sort(
      (a, b) => Number(b.degree ?? b.in_degree ?? 0) - Number(a.degree ?? a.in_degree ?? 0)
    );
    result.topHubs = sorted.slice(0, Math.min(50, Math.max(1, options.topHubs)));
  }

  return result;
}

export function readDailyLogs(vaultRoot: string, options: { date?: string; recent?: number } = {}) {
  const realRoot = fs.realpathSync(expandHome(vaultRoot));
  const dailyDir = path.join(realRoot, "memory", "daily");
  if (!fs.existsSync(dailyDir)) {
    return { dailyDir: "memory/daily", files: [], note: "memory/daily directory does not exist yet." };
  }

  const files = fs
    .readdirSync(dailyDir)
    .filter((f) => f.endsWith(".md"))
    .sort()
    .reverse();

  if (options.date) {
    const match = files.find((f) => f.includes(options.date!));
    if (!match) return { date: options.date, found: false, availableRecent: files.slice(0, 10) };
    const note = readVaultNote(vaultRoot, `memory/daily/${match}`);
    return { date: options.date, found: true, note };
  }

  const count = Math.min(14, Math.max(1, options.recent ?? 5));
  return {
    totalFiles: files.length,
    recentFiles: files.slice(0, count).map((f) => `memory/daily/${f}`),
  };
}

function parseSimpleFrontmatter(content: string): Record<string, string> {
  if (!content.startsWith("---\n")) return {};
  const end = content.indexOf("\n---", 4);
  if (end === -1) return {};
  const block = content.slice(4, end);
  const meta: Record<string, string> = {};
  for (const line of block.split("\n")) {
    const idx = line.indexOf(":");
    if (idx > 0) {
      const k = line.slice(0, idx).trim();
      const v = line.slice(idx + 1).trim();
      if (k && v) meta[k] = v;
    }
  }
  return meta;
}

export function listWikiNotes(vaultRoot: string, options: { query?: string; limit?: number } = {}) {
  const realRoot = fs.realpathSync(expandHome(vaultRoot));
  const wikiDir = path.join(realRoot, "wiki");
  const files = walkMarkdownFiles(wikiDir);
  const q = options.query?.toLowerCase();
  const limit = Math.min(200, Math.max(1, options.limit ?? 50));

  const notes: Array<{ path: string; frontmatter: Record<string, string> }> = [];
  for (const filePath of files) {
    const rel = path.relative(realRoot, filePath).split(path.sep).join("/");
    if (q && !rel.toLowerCase().includes(q)) continue;
    const head = fs.readFileSync(filePath, "utf8").slice(0, 1024);
    notes.push({ path: rel, frontmatter: parseSimpleFrontmatter(head) });
    if (notes.length >= limit) break;
  }

  return { totalWikiFiles: files.length, returned: notes.length, notes };
}
