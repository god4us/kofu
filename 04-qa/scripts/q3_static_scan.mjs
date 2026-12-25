/**
 * Q3B Static Security & XSS Sink Scan — Kofu (PRJ-02)
 * STRICT READ-ONLY terhadap 03-app/.
 */
import fs from "node:fs";
import path from "node:path";

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (["node_modules", ".next", "sqlc"].includes(e.name)) continue;
      walk(p, out);
    } else {
      out.push(p);
    }
  }
  return out;
}

const feFiles = walk("C:\\Users\\RIFKYFRDS\\Documents\\3. PRJ\\kofu\\03-app\\frontend\\src").filter((f) =>
  /\.(ts|tsx|js|jsx|mjs)$/.test(f),
);
const fePatterns = [
  ["dangerouslySetInnerHTML", /dangerouslySetInnerHTML/],
  ["innerHTML", /\.innerHTML\s*=/],
  ["outerHTML", /\.outerHTML\s*=/],
  ["document.write", /document\.write\s*\(/],
  ["eval(", /\beval\s*\(/],
  ["new Function", /new\s+Function\s*\(/],
  ["javascript: href", /href\s*=\s*\{?['"`]?\s*javascript:/i],
  ["NEXT_PUBLIC_SECRET", /NEXT_PUBLIC_[A-Z_]*(SECRET|SERVER_KEY|PASSWORD|DATABASE|PRIVATE)/],
];

console.log(`=== FE STATIC SCAN (${feFiles.length} files) ===`);
for (const [lbl, re] of fePatterns) {
  const hits = [];
  for (const f of feFiles) {
    const lines = fs.readFileSync(f, "utf8").split(/\r?\n/);
    lines.forEach((l, i) => {
      if (re.test(l)) hits.push(`${path.basename(f)}:${i + 1}: ${l.trim().slice(0, 100)}`);
    });
  }
  console.log(`${lbl}: ${hits.length}`);
  for (const h of hits.slice(0, 8)) console.log(`  ${h}`);
}

const beFiles = walk("C:\\Users\\RIFKYFRDS\\Documents\\3. PRJ\\kofu\\03-app\\backend").filter(
  (f) => f.endsWith(".go") && !f.endsWith("_test.go"),
);
const bePatterns = [
  ["fmt.Sprintf SQL", /fmt\.Sprintf\s*\([^)]*(SELECT|INSERT|UPDATE|DELETE)\b/i],
  ["raw SQL concat", /(SELECT|INSERT|UPDATE|DELETE)\b[^;\n]*"\s*\+\s*/i],
  ["/dev/ route", /"\/dev\//],
  ["hardcoded prod secret", /(sk_live_|AKIA[0-9A-Z]{16}|-----BEGIN (RSA |EC )?PRIVATE KEY)/],
  ["mock_action reference", /mock_action|mark_paid/i],
];

console.log(`\n=== BE STATIC SCAN (${beFiles.length} non-test .go files) ===`);
for (const [lbl, re] of bePatterns) {
  const hits = [];
  for (const f of beFiles) {
    const lines = fs.readFileSync(f, "utf8").split(/\r?\n/);
    lines.forEach((l, i) => {
      if (re.test(l)) hits.push(`${path.basename(f)}:${i + 1}: ${l.trim().slice(0, 100)}`);
    });
  }
  console.log(`${lbl}: ${hits.length}`);
  for (const h of hits.slice(0, 8)) console.log(`  ${h}`);
}
