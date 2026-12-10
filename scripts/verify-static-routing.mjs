import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";

await access("dist/index.html");
await access("dist/404.html");
const fallback = await readFile("dist/404.html", "utf8");
assert.match(fallback, /window\.location\.replace\(["']\/["']\)/);
assert.doesNotMatch(fallback, /DayTogether|__route=/);
const redirects = await readFile("dist/_redirects", "utf8");
assert.match(redirects, /^\\/intelligence\\s+\\/index\\.html\\s+200$/m);
assert.match(redirects, /^\\/share\\/\\*\\s+\\/index\\.html\\s+200$/m);
assert.match(redirects, /^\\/backoffice\\s+\\/index\\.html\\s+200$/m);
console.log("Money102 SPA deep routes and fallback verified.");
