import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright";
import { classifyFile } from "../worker/documents.js";

const workerSource = await readFile(new URL("../src/excel-preview.worker.ts", import.meta.url), "utf8");
const previewSource = await readFile(new URL("../src/ExcelPreview.tsx", import.meta.url), "utf8");
assert.match(previewSource, /new Worker\(new URL\("\.\/excel-preview\.worker\.ts", import\.meta\.url\)/, "Excel parser must run in a dedicated module worker");
assert.doesNotMatch(previewSource, /from ["']exceljs-hardened["']/, "ExcelJS must not be imported into the UI thread");
assert.match(workerSource, /from ["']exceljs-hardened["']/, "the worker must own the ExcelJS dependency");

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
  await page.waitForFunction(() => document.querySelectorAll(".excel-table tbody tr").length === 500, null, { timeout: 30000 });
  assert.equal(await page.locator(".excel-table tbody tr").count(), 500, "first page must render 500 actual worksheet rows");
  assert.ok(await page.locator(".excel-table thead").getByText("AS").count(), "preview must include columns beyond the previous 40-column limit");
  const blankRow = page.locator(".excel-table tbody tr").nth(199);
  assert.equal((await blankRow.locator("th").first().textContent())?.trim(), "200", "blank rows must retain their original worksheet row number");
  assert.equal(await blankRow.locator("td").first().textContent(), "", "blank rows must not be collapsed out of the worksheet");

  await page.getByRole("button", { name: "ถัดไป" }).click();
  await page.waitForFunction(() => document.querySelectorAll(".excel-table tbody tr").length === 121, null, { timeout: 30000 });
  assert.equal(await page.locator(".excel-table tbody tr").count(), 121, "second page must include every remaining worksheet row");
  assert.ok(await page.getByText("R620C45").count(), "last dense row and last column must be accessible");
  assert.ok(await page.getByText("SPARSE_AS_621").count(), "sparse far-right column values must be accessible");

  await tabs.nth(1).click();
  await page.waitForFunction(() => document.querySelectorAll(".excel-table tbody tr").length > 0, null, { timeout: 30000 });
  assert.ok(await page.locator(".excel-table tbody tr").count() > 0, "second worksheet must render data rows");
  await tabs.nth(2).click();
  await page.waitForFunction(() => document.querySelectorAll(".excel-table tbody tr").length > 0, null, { timeout: 30000 });
  assert.ok(await page.locator(".excel-table tbody tr").count() > 0, "third worksheet must render data rows");
  assert.deepEqual(pageErrors, [], "browser must not throw while loading the Excel preview");

  console.log("PASS: Excel preview preserves blank row positions, all worksheets, 621 rows, and sparse data in column AS.");
} finally {
  if (browser) await browser.close();
  server.kill("SIGTERM");
}
