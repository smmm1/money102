import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright";
import { classifyFile } from "../worker/documents.js";

const sampleBytes = new Uint8Array(await readFile(new URL("../public/sample-files/16-sales-register.xlsx", import.meta.url)));
const typoNamedFile = new File([sampleBytes], "sales-register.xlxs");
const typoClassification = await classifyFile(typoNamedFile, sampleBytes);
assert.equal(typoClassification.kind, "Excel", "valid XLSX bytes with .xlxs typo must still be classified as Excel");
assert.equal(typoClassification.mime, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");

const port = 4178;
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
    try {
      const response = await fetch(`${origin}/tests/excel-preview-harness.html`);
      if (response.ok) { ready = true; break; }
    } catch { /* wait for Vite to start */ }
    await delay(500);
  }
  assert.equal(ready, true, "Vite test server did not become ready");

  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  const page = await browser.newPage();
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  const manifestResponse = await page.request.get(`${origin}/sample-files/manifest.json`);
  assert.equal(manifestResponse.status(), 200, "sample manifest must be served");
  const manifest = await manifestResponse.json();
  assert.ok(manifest.some((item) => item.name === "16-sales-register.xlsx"), "generated manifest must include the XLSX sample");

  const workbookResponse = await page.request.get(`${origin}/sample-files/16-sales-register.xlsx`);
  assert.equal(workbookResponse.status(), 200, "XLSX sample must be downloadable");
  assert.ok(Number(workbookResponse.headers()["content-length"] || 0) > 1000, "XLSX sample must not be an empty file");

  await page.goto(`${origin}/tests/excel-preview-harness.html`);
  await page.waitForSelector(".excel-preview", { timeout: 30000 });
  await page.waitForFunction(() => document.querySelectorAll(".excel-sheet-tabs button").length >= 1, null, { timeout: 30000 });

  const tabs = page.locator(".excel-sheet-tabs button");
  assert.equal(await tabs.count(), 3, "workbook must render all three worksheets");
  assert.ok(await page.locator(".excel-table tbody tr").count() > 0, "first worksheet must render data rows");

  await tabs.nth(1).click();
  assert.ok(await page.locator(".excel-table tbody tr").count() > 0, "second worksheet must render data rows");
  await tabs.nth(2).click();
  assert.ok(await page.locator(".excel-table tbody tr").count() > 0, "third worksheet must render data rows");
  assert.deepEqual(pageErrors, [], "browser must not throw while loading the Excel preview");

  console.log("PASS: sample XLSX downloads, parses in Chromium, renders 3 worksheets, and switches between sheets.");
} finally {
  if (browser) await browser.close();
  server.kill("SIGTERM");
}
