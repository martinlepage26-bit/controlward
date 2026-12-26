import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export function expandHome(inputPath: string): string {
  if (inputPath === "~") return os.homedir();
  if (inputPath.startsWith("~/")) {
    return path.join(os.homedir(), inputPath.slice(2));
  }
  return inputPath;
}

/**
 * Resolves `target` strictly inside `rootDir`.
 * Rejects path traversal (`..`), absolute paths outside root, and symlink escapes.
 */
export function resolveConfinedPath(rootDir: string, target: string): { absolutePath: string; relativePath: string } {
  const realRoot = fs.realpathSync(expandHome(rootDir));
  const cleaned = target.replace(/^\/+/, "");
  if (!cleaned || cleaned === ".") {
    return { absolutePath: realRoot, relativePath: "." };
  }

  const candidate = path.resolve(realRoot, cleaned);
  const rel = path.relative(realRoot, candidate);
  if (rel.startsWith("..") || path.isAbsolute(rel)) {
    throw new Error(`Path escapes allowed root: ${target}`);
  }

  // If the target or any existing ancestor is a symlink, verify its realpath stays inside root.
  let probe = candidate;
  while (!fs.existsSync(probe)) {
    const parent = path.dirname(probe);
    if (parent === probe) break;
    probe = parent;
  }
  if (fs.existsSync(probe)) {
    const realProbe = fs.realpathSync(probe);
    const probeRel = path.relative(realRoot, realProbe);
    if (probeRel.startsWith("..") || path.isAbsolute(probeRel)) {
      throw new Error(`Symlink escapes allowed root: ${target}`);
    }
  }

  return { absolutePath: candidate, relativePath: rel.split(path.sep).join("/") };
}
