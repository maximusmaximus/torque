#!/usr/bin/env node
// Idempotent Cloudflare provisioning helper for Atelier apps.
// Run locally with authenticated Wrangler: node scripts/provision-cf.mjs <appname>
import { execFileSync } from "node:child_process";

const app = (process.argv[2] || "").trim().toLowerCase();
if (!/^[a-z]+$/.test(app)) {
  console.error("Usage: node scripts/provision-cf.mjs <onewordappname>");
  process.exit(1);
}
const dryRun = process.argv.includes("--dry-run");
const plan = [
  ["d1", ["create", `${app}-db`]],
  ["r2", ["bucket", "create", `${app}-media`]],
  ["kv", ["namespace", "create", `${app.toUpperCase()}_KV`]],
];
for (const [svc, args] of plan) {
  const cmd = `npx --yes wrangler ${svc} ${args.join(" ")}`;
  if (dryRun) {
    console.log(`[dry-run] ${cmd}`);
    continue;
  }
  try {
    console.log(`Provisioning: ${cmd}`);
    execFileSync("npx", ["--yes", "wrangler", svc, ...args], { stdio: "inherit" });
  } catch (e) {
    console.log(`Note: ${svc} step exited non-zero (resource may already exist).`);
  }
}
