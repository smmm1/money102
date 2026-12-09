import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright";

const port = 4179;
const origin = `http://127.0.0.1:${port}`;
const server = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "--host", "127.0.0.1", "--port", String(port), "--strictPort"], {
  stdio: "inherit",
  env: { ...process.env, BROWSER: "none" },
});
let browser;
try {
  let ready = false;
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (server.exitCode !== null) throw new Error(`Vite exited with code ${server.exitCode}`);
    try { const response = await fetch(`${origin}/tests/document-preview-harness.html`); if (response.ok) { ready = true; break; } } catch {}
    await delay(500);
  }
  assert.equal(ready, true, "Document preview test server did not become ready");
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  const page = await browser.newPage();
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto(`${origin}/tests/document-preview-harness.html`);
  await page.waitForSelector('[data-testid="csv"] .csv-table tbody tr', { timeout: 30000 });
  assert.ok(await page.locator('[data-testid="csv"] .csv-table thead th').count() >= 4, "CSV columns must render");
  assert.ok(await page.locator('[data-testid="csv"] .csv-table tbody tr').count() >= 10, "CSV data rows must render");
  assert.equal(await page.locator('[data-testid="tsv"] .csv-table thead th').count(), 4, "TSV columns must render");
  assert.equal(await page.locator('[data-testid="tsv"] .csv-table tbody tr').count(), 3, "TSV rows must render");
  assert.ok(await page.locator('[data-testid="markdown"] .markdown-preview h2, [data-testid="markdown"] .markdown-preview h3').count() > 0, "Markdown headings must render");
  assert.ok(await page.locator('[data-testid="text"] .text-preview').textContent(), "TXT contents must render");
  assert.ok(await page.locator('[data-testid="docx"] .word-preview').textContent(), "DOCX contents must render");
  await page.waitForSelector('[data-testid="pdf"] .pdf-page-count', { timeout: 30000 });
  await page.locator('[data-testid="pdf"]').scrollIntoViewIfNeeded();
  await page.waitForSelector('[data-testid="pdf"] canvas.pdf-page-canvas', { timeout: 30000 });
  await page.waitForFunction(() => {
    const img = document.querySelector('[data-testid="image"] img');
    return img instanceof HTMLImageElement && img.complete && img.naturalWidth > 0;
  }, null, { timeout: 15000 });
  assert.ok(await page.locator('[data-testid="audio"] audio[controls]').count(), "Audio preview controls must render");\n  assert.equal(await page.locator('[data-testid="encoding"]').textContent(), "EncodingAB", "UTF-16LE text must decode correctly");
  assert.deepEqual(pageErrors, [], "Browser must not throw while rendering document previews");
  console.log("PASS: CSV, TSV, Markdown, TXT, DOCX, PDF canvas, SVG image, and UTF-16LE encoding rendered in Chromium.");
} finally {
  if (browser) await browser.close();
  server.kill("SIGTERM");
}
