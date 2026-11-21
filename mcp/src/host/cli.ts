#!/usr/bin/env node
import { LocalMcpPool } from "./mcpPool.js";
import { OllamaClient } from "./ollama.js";
import { runLocalOrchestration } from "./orchestrator.js";

function parseArgs(argv: string[]) {
  let model = "auto";
  let think: boolean | undefined;
  const parts: string[] = [];
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--model" && argv[i + 1]) {
      model = argv[i + 1];
      i += 1;
    } else if (argv[i] === "--no-think") {
      think = false;
    } else if (argv[i] === "--think") {
      think = true;
    } else {
      parts.push(argv[i]);
    }
  }
  return { model, think, prompt: parts.join(" ").trim() };
}

async function main() {
  const { model, think, prompt } = parseArgs(process.argv.slice(2));
  if (!prompt) {
    console.error('Usage: npm run chat -- [--model gpt-oss:20b|gemma4:e2b|qwen3.8:27b|auto] [--no-think] "Your question"');
    process.exit(1);
  }

  const ollama = new OllamaClient();
  const pool = new LocalMcpPool();
  await pool.connectAll();
  try {
    const res = await runLocalOrchestration(ollama, pool, { prompt, model, think });
    if (res.toolTrace.length > 0) {
      console.error(`[${res.model}] tools called (${res.toolTrace.length}) in ${res.elapsedMs}ms:`);
      for (const t of res.toolTrace) {
        console.error(`  - ${t.server}.${t.tool} (${t.ok ? "ok" : "error"}, ${t.durationMs}ms)`);
      }
      console.error("");
    }
    console.log(res.reply);
  } finally {
    await pool.closeAll();
  }
}

main().catch((err) => {
  console.error("controlward local chat error:", err instanceof Error ? err.message : err);
  process.exit(1);
});
