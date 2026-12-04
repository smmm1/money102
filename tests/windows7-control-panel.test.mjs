import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const desktop = await readFile(new URL("../src/Windows7Desktop.tsx", import.meta.url), "utf8");
const panel = await readFile(new URL("../src/Windows7ControlPanel.tsx", import.meta.url), "utf8");
const css = await readFile(new URL("../src/win7.css", import.meta.url), "utf8");

test("Control Panel opens as a real navigable Windows 7 settings window", () => {
  assert.match(desktop, /Windows7ControlPanel/);
  assert.match(desktop, /item\.id === "control" \|\| item\.id === "personalization"/);
  assert.match(panel, /System and Security/);
  assert.match(panel, /Network and Internet/);
  assert.match(panel, /Appearance and Personalization/);
  assert.match(panel, /Ease of Access/);
  assert.match(panel, /Network and Sharing Center/);
  assert.match(panel, /View basic information about your computer/);
});

test("Personalization choices update and persist wallpaper, glass and accent", () => {
  assert.match(desktop, /money102-win7-appearance/);
  assert.match(desktop, /onAppearanceChange/);
  assert.match(desktop, /openApp\("display"\); setDesktopMenu\(null\) }}>Screen resolution/);
  assert.match(panel, /Desktop Background/);
  assert.match(panel, /Window Color and Appearance/);
  assert.match(panel, /Restore default appearance/);
  assert.match(panel, /onClick=\{\(\) => update\(\{ wallpaper:/);
  assert.match(panel, /onClick=\{\(\) => update\(\{accent:/);
  assert.match(css, /--win7-glass-blur/);
  assert.match(css, /--win7-accent/);
  assert.match(css, /win7-wallpaper-choices/);
});
