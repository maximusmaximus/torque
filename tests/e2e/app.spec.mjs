import { createServer } from "node:http";
import { readFileSync, existsSync, statSync } from "node:fs";
import { join, extname, resolve } from "node:path";
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const DIST = resolve("dist");
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json" };

let server;
let baseUrl;

test.beforeAll(async () => {
  server = createServer((req, res) => {
    const p = (req.url || "/").split("?")[0];
    let file = join(DIST, p === "/" ? "index.html" : p);
    if (!existsSync(file) || statSync(file).isDirectory()) file = join(DIST, "index.html");
    res.writeHead(200, { "content-type": MIME[extname(file)] || "application/octet-stream" });
    res.end(readFileSync(file));
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

test.afterAll(async () => {
  await new Promise((r) => server.close(r));
});

const VIEWPORTS = [
  { name: "mobile", width: 390, height: 844 },
  { name: "tablet", width: 820, height: 1180 },
  { name: "desktop", width: 1440, height: 900 },
];

for (const vp of VIEWPORTS) {
  test(`no horizontal overflow and zero serious/critical axe issues (${vp.name})`, async ({ page }) => {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.goto(baseUrl);
    await page.waitForTimeout(350);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    expect(overflow).toBe(false);
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze();
    const severe = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(severe, JSON.stringify(severe.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) })))).toEqual([]);
  });
}

test.describe("reduced motion and info rule", () => {
  test.use({ reducedMotion: "reduce" });
  test("every module has 'i' popover closable with Escape, gear shift works, and reduced motion hides loader", async ({ page }) => {
    await page.goto(baseUrl);
    await page.waitForTimeout(400);
    await page.click("#btn-up");
    await expect(page.locator("#status-line")).toContainText("G2");
    const buttons = page.locator(".info-btn");
    const count = await buttons.count();
    expect(count).toBeGreaterThanOrEqual(5);
    for (let i = 0; i < count; i++) {
      const btn = buttons.nth(i);
      await btn.click();
      await expect(btn).toHaveAttribute("aria-expanded", "true");
      await page.keyboard.press("Escape");
      await expect(btn).toHaveAttribute("aria-expanded", "false");
    }
    await expect(page.locator("#boot-loader")).toHaveClass(/hidden/);
  });
});
