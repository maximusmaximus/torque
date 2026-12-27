#!/usr/bin/env node
// Zero-dependency offline stdio MCP server wrapping src/mcp/server.js.
import readline from "node:readline";
import { handleMcpRpc } from "../src/mcp/server.js";

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on("line", async (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  try {
    const req = JSON.parse(trimmed);
    const res = await handleMcpRpc(req, { baseUrl: "http://localhost:8787" });
    process.stdout.write(JSON.stringify(res) + "\n");
  } catch (e) {
    process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: String(e.message || e) } }) + "\n");
  }
});
