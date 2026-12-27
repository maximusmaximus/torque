#!/usr/bin/env node
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const assetsDir = join(root, "dist", "assets");
const BUDGET_BYTES = 200 * 1024;
if (!existsSync(assetsDir)) {
  console.error("dist/assets not found; run npm run build first.");
  process.exit(1);
}
let totalGz = 0;
for (const file of readdirSync(assetsDir)) {
  if (!file.endsWith(".js")) continue;
  const gz = gzipSync(readFileSync(join(assetsDir, file))).length;
  totalGz += gz;
  console.log(`JS ${file}: ${(gz / 1024).toFixed(2)} KB gz`);
}
if (totalGz > BUDGET_BYTES) {
  console.error(`Bundle budget exceeded: ${totalGz} > ${BUDGET_BYTES} bytes`);
  process.exit(1);
}
console.log(`Bundle budget passed: ${(totalGz / 1024).toFixed(2)} KB / 200.00 KB gz`);
