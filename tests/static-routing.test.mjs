import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const app = await readFile(new URL("../src/App.tsx", import.meta.url), "utf8");
const auth = await readFile(new URL("../src/CloudAuth.tsx", import.meta.url), "utf8");
const desktop = await readFile(new URL("../src/Win2000Desktop.tsx", import.meta.url), "utf8");
const nexus = await readFile(new URL("../src/Nexus.tsx", import.meta.url), "utf8");
const worker = await readFile(new URL("../workers/money102-api.js", import.meta.url), "utf8");
const fallback = await readFile(new URL("../public/404.html", import.meta.url), "utf8");

test("the application entry point mounts the desktop shell without a login gate", () => {
  assert.match(app, /import CloudAuth from ["']\.\/CloudAuth["']/);
  assert.match(app, /return <CloudAuth \/>/);
  assert.doesNotMatch(auth, /\/api\/auth\/signin|\/api\/auth\/me|เข้าสู่ระบบ/);
  assert.doesNotMatch(app, /DayTogether|Savings|Health|SplitBill/);
});

test("the Windows 2000 desktop opens NEXUS directly without login or logoff controls", () => {
  assert.match(auth, /<Win2000Desktop nexusContent=\{<Nexus \/>\} \/>/);
  assert.doesNotMatch(auth, /onSignOut|email|\/api\/auth|เข้าสู่ระบบ/);
  assert.doesNotMatch(desktop, /onSignOut|Log Off|ออกจากระบบ/);
  assert.match(desktop, /openWindow\("nexus", "NEXUS"/);
  assert.match(desktop, /nexusContent/);
  assert.doesNotMatch(nexus, /onSignOut|nx-logout|user\.email/);
  assert.match(nexus, /X-Money102-Guest-ID/);
  assert.match(nexus, /characterId=/);
  assert.match(nexus, /setTurns\(\[\]\)/);
});

test("the Worker accepts isolated guest identities for story data and preserves legacy auth endpoints", () => {
  assert.match(worker, /\/api\/auth\/signin/);
  assert.match(worker, /\/api\/auth\/me/);
  assert.match(worker, /\/api\/auth\/logout/);
  assert.match(worker, /getGuestUser\(request, env\.DB\)/);
  assert.match(worker, /X-Money102-Guest-ID/);
  assert.match(worker, /money102-guest:/);
  assert.match(worker, /\/api\/story\//);
  assert.match(worker, /applyStateUpdates\(state, parsed\.state_updates, selectedCharacter\.id\)/);
  assert.match(worker, /json_extract\(metadata_json/);
  assert.match(worker, /checkAuthRateLimit/);
  assert.match(worker, /auth_rate_limits/);
  assert.doesNotMatch(worker, /DayTogether|\/api\/state|\/api\/simulator|auth\/account|auth\/password|user_app_data|SUPABASE/);
});

test("NEXUS starts with world rules only and does not seed a previous roleplay", () => {
  assert.match(nexus, /WORLD_SETTING/);
  assert.match(nexus, /ตัวละครเริ่มต้น/);
  assert.match(nexus, /currentSceneCharacterIds/);
  assert.match(nexus, /dossiers/);
  assert.doesNotMatch(nexus, /Blue Dragon|ภารกิจแรงก์ B|สมาชิกธรรมดา|ไม่รับเงินเดือน|Kim Taegwon/);
});

test("the static fallback returns unknown paths to the single-page application", () => {
  assert.match(fallback, /window\.location\.replace\(["']\/["']\)/);
  assert.doesNotMatch(fallback, /DayTogether|__route=/);
});
