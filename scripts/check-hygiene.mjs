#!/usr/bin/env node
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve, dirname, extname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const skip = new Set([".git", "node_modules", ".wrangler", "dist", "playwright-report", "test-results"]);
const exts = new Set([".md", ".js", ".mjs", ".css", ".html", ".json", ".jsonc", ".yml"]);
const rules = [
  ["local path", /\/Users\/[A-Za-z0-9._-]+|[A-Za-z]:\\Users\\|\/home\/[A-Za-z0-9._-]+/],
  ["private key", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ["token", /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|sk-[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16})\b/],
  ["wallet", /\b0x[a-fA-F0-9]{40}\b/],
  ["device hostname", /\b[A-Za-z0-9-]+\.(?:local|lan|ts\.net)\b/],
];
const emailRe = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const errs = [];
function walk(dir) {
  for (const name of readdirSync(dir)) {
    if (skip.has(name)) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (exts.has(extname(p))) {
      readFileSync(p, "utf8").split("\n").forEach((line, i) => {
        for (const [label, re] of rules) if (re.test(line)) errs.push(`${p}:${i + 1}: ${label}`);
        for (const m of line.matchAll(emailRe)) {
          if (!/@users\.noreply\.github\.com$/i.test(m[0])) errs.push(`${p}:${i + 1}: non-noreply email`);
        }
      });
    }
  }
}
walk(root);
if (errs.length) {
  console.error("Hygiene failed:\n" + errs.join("\n"));
  process.exit(1);
}
console.log("Hygiene passed.");
