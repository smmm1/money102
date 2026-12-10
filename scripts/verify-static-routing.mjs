import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";

await access("dist/index.html");
await access("dist/404.html");
const fallback = await readFile("dist/404.html", "utf8");
assert.match(fallback, /window\.location\.replace\(["']\/["']\)/);
assert.doesNotMatch(fallback, /DayTogether|__route=/);
const redirects = await readFile("dist/_redirects", "utf8");
const redirectLines = redirects.split(/\r?\n/).map(line => line.trim());
assert.ok(redirectLines.includes("/intelligence /index.html 200"));
assert.ok(redirectLines.includes("/share/* /index.html 200"));
assert.ok(redirectLines.includes("/backoffice /index.html 200"));
console.log("Money102 SPA deep routes and fallback verified.");
console.log("Money102 SPA deep routes and fallback verified.");
