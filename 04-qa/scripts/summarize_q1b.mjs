import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const dir = path.dirname(fileURLToPath(import.meta.url));
const r = JSON.parse(fs.readFileSync(path.join(dir, "q1_ios_audit_results.json"), "utf8"));

console.log("=== UNIQUE CONSOLE ERRORS ===");
const conMap = new Map();
for (const e of r.entries) {
  for (const c of e.consoleErrors) {
    const k = c.slice(0, 220);
    const v = conMap.get(k) || { count: 0, routes: new Set() };
    v.count++;
    v.routes.add(`${e.role}:${e.route}@${e.viewport}`);
    conMap.set(k, v);
  }
}
for (const [k, v] of conMap) console.log(`${v.count}x ${k} | ex: ${[...v.routes].slice(0, 4).join(", ")}`);

console.log("\n=== BROKEN IMAGES ===");
const imgMap = new Map();
for (const e of r.entries) {
  for (const b of e.brokenImages) {
    const k = `${b.src} (alt=${b.alt})`;
    const v = imgMap.get(k) || { count: 0, routes: new Set() };
    v.count++;
    v.routes.add(`${e.route}@${e.viewport}`);
    imgMap.set(k, v);
  }
}
for (const [k, v] of imgMap) console.log(`${v.count}x ${k} | ex: ${[...v.routes].slice(0, 4).join(", ")}`);

console.log("\n=== SMALL TOUCH TARGETS ===");
const tMap = new Map();
for (const e of r.entries) {
  for (const t of e.smallTargets) {
    const k = `${e.route} | ${t.selector} | "${t.text}" | ${t.width}x${t.height}${t.inline ? " (inline)" : ""}`;
    tMap.set(k, tMap.has(k) ? `${tMap.get(k)},${e.viewport}` : e.viewport);
  }
}
for (const [k, v] of tMap) console.log(`[${v}] ${k}`);

console.log("\n=== FAILED ASSETS (HTTP >= 400) ===");
const fMap = new Map();
for (const e of r.entries) {
  for (const f of e.failedAssets) {
    const k = `${f.status} ${f.type} ${f.url}`;
    const v = fMap.get(k) || { count: 0, routes: new Set() };
    v.count++;
    v.routes.add(e.route);
    fMap.set(k, v);
  }
}
for (const [k, v] of fMap) console.log(`${v.count}x ${k} | ex: ${[...v.routes].slice(0, 4).join(", ")}`);

console.log("\n=== OVERFLOW / FONT / INPUT / 404 ===");
console.log("routes404:", r.summary.routes404);
console.log("overflow:", r.entries.filter((e) => e.overflowPx > 0));
console.log("smallFonts:", r.entries.filter((e) => e.smallFontsCount > 0));
console.log("smallInputs:", r.entries.filter((e) => e.smallInputsCount > 0));
console.log("\n=== NON-GOAL & PWA ===");
console.log("pwa:", JSON.stringify(r.pwa));
console.log("nonGoalFindings:", JSON.stringify(r.nonGoalFindings));
