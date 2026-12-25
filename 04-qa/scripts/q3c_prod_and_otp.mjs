/**
 * Q3C Verifikasi Mode APP_ENV=production + Startup Guards + OTP Max Attempts & wa_otps.otp_hash Check
 */
import { execFileSync, spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ENV_FILE = "C:\\Users\\RIFKYFRDS\\Documents\\3. PRJ\\kofu\\03-app\\backend\\.env";
const BACKEND_DIR = "C:\\Users\\RIFKYFRDS\\Documents\\3. PRJ\\kofu\\03-app\\backend";
const PSQL_PATH = "C:\\Program Files\\PostgreSQL\\17\\bin\\psql.exe";
const PROD_PORT = "8089";
const PROD_BASE = `http://127.0.0.1:${PROD_PORT}`;

function readEnvFile() {
  const map = {};
  for (const line of fs.readFileSync(ENV_FILE, "utf8").split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const eq = t.indexOf("=");
    if (eq > 0) map[t.slice(0, eq).trim()] = t.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
  }
  return map;
}

const baseEnv = readEnvFile();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function psqlQuery(sql) {
  return execFileSync(PSQL_PATH, [baseEnv.DATABASE_URL, "-At", "-F", "|", "-c", sql], { encoding: "utf8" }).trim();
}

async function req(url, { method = "GET", token, body } = {}) {
  const hdrs = {};
  if (token) hdrs["Authorization"] = `Bearer ${token}`;
  let fetchBody;
  if (body !== undefined) {
    hdrs["Content-Type"] = "application/json";
    fetchBody = JSON.stringify(body);
  }
  const r = await fetch(url, { method, headers: hdrs, body: fetchBody });
  const text = await r.text().catch(() => "");
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {}
  return { status: r.status, headers: r.headers, text, json };
}

async function waitForHealth(url, tries = 40) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url);
      if (r.ok) return true;
    } catch {}
    await sleep(250);
  }
  return false;
}

function testStartupReject(binPath, label, overrides, expectSubstring) {
  try {
    execFileSync(binPath, [], {
      cwd: BACKEND_DIR,
      env: {
        ...process.env,
        ...baseEnv,
        APP_ENV: "production",
        PORT: "8091",
        JWT_ACCESS_SECRET: crypto.randomBytes(32).toString("hex"),
        JWT_REFRESH_SECRET: crypto.randomBytes(32).toString("hex"),
        CORS_ALLOWED_ORIGINS: "https://kofu.id",
        PAYMENT_PROVIDER: "midtrans",
        MIDTRANS_SERVER_KEY: "SB-Mid-server-test-only-123456",
        ...overrides,
      },
      timeout: 5000,
      stdio: "pipe",
      encoding: "utf8",
    });
    return { passed: false, detail: `${label}: expected startup failure, but process exited 0` };
  } catch (err) {
    const out = `${err.stdout || ""}${err.stderr || ""}`.trim().slice(0, 260);
    const ok = out.includes(expectSubstring);
    return { passed: ok, detail: out };
  }
}

async function main() {
  const results = {};
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "kofu-q3c-"));
  const binPath = path.join(tmpDir, "kofu-api-test.exe");

  try {
    execFileSync("go", ["build", "-o", binPath, "./cmd/api"], { cwd: BACKEND_DIR, stdio: "inherit" });

    // 1. Test all 3 startup rejections in APP_ENV=production
    console.log("=== Q3C.1: APP_ENV=production Startup Guards ===");
    results.weakSecretRejected = testStartupReject(
      binPath,
      "weakSecret",
      { JWT_ACCESS_SECRET: "short", JWT_REFRESH_SECRET: "short" },
      "JWT_ACCESS_SECRET",
    );
    console.log(`[${results.weakSecretRejected.passed ? "PASS" : "FAIL"}] Weak JWT secret rejected :: ${results.weakSecretRejected.detail}`);

    results.wildcardCorsRejected = testStartupReject(
      binPath,
      "wildcardCors",
      { CORS_ALLOWED_ORIGINS: "*" },
      "CORS_ALLOWED_ORIGINS",
    );
    console.log(`[${results.wildcardCorsRejected.passed ? "PASS" : "FAIL"}] Wildcard CORS rejected :: ${results.wildcardCorsRejected.detail}`);

    results.mockPaymentRejected = testStartupReject(
      binPath,
      "mockPayment",
      { PAYMENT_PROVIDER: "mock" },
      "PAYMENT_PROVIDER",
    );
    console.log(`[${results.mockPaymentRejected.passed ? "PASS" : "FAIL"}] PAYMENT_PROVIDER=mock rejected :: ${results.mockPaymentRejected.detail}`);

    // 2. Boot valid APP_ENV=production binary
    console.log("\n=== Q3C.2: Live valid APP_ENV=production checks (port 8089) ===");
    const prodProc = spawn(binPath, [], {
      cwd: BACKEND_DIR,
      env: {
        ...process.env,
        ...baseEnv,
        APP_ENV: "production",
        PORT: PROD_PORT,
        COOKIE_SECURE: "false",
        CORS_ALLOWED_ORIGINS: "https://kofu.id",
        JWT_ACCESS_SECRET: crypto.randomBytes(32).toString("hex"),
        JWT_REFRESH_SECRET: crypto.randomBytes(32).toString("hex"),
        PAYMENT_PROVIDER: "midtrans",
        MIDTRANS_SERVER_KEY: "SB-Mid-server-test-only-123456",
        WA_PROVIDER: "mock",
      },
      stdio: "ignore",
    });

    try {
      const ready = await waitForHealth(`${PROD_BASE}/healthz`, 40);
      if (!ready) throw new Error("Server production sementara gagal start di port 8089");

      const sf = await req(`${PROD_BASE}/api/v1/storefront`);
      const hsts = sf.headers.get("strict-transport-security") || "";
      results.prodHsts = { passed: /max-age=\d+/i.test(hsts), detail: hsts };
      console.log(`[${results.prodHsts.passed ? "PASS" : "FAIL"}] Production HSTS header :: ${hsts}`);

      const devRoutes = ["/dev/otp", "/dev/seed", "/dev/reset", "/api/v1/dev/otp", "/api/v1/dev/login"];
      const devRes = [];
      for (const p of devRoutes) {
        const r = await req(`${PROD_BASE}${p}`);
        devRes.push(`${p}=${r.status}`);
      }
      const devAll404 = devRes.every((x) => x.endsWith("=404"));
      results.devRoutesDisabled = { passed: devAll404, detail: devRes.join(", ") };
      console.log(`[${devAll404 ? "PASS" : "FAIL"}] /dev/* routes in production :: ${devRes.join(", ")}`);

      const rinaLogin = await req(`${PROD_BASE}/api/v1/auth/login`, {
        method: "POST",
        body: { identifier: "bunda_rina", password: "Kofu1234" },
      });
      const rinaToken = rinaLogin.json.data.access_token;
      const rinaOrds = await req(`${PROD_BASE}/api/v1/orders?limit=20`, { token: rinaToken });
      const pend = rinaOrds.json.data.items.find((o) => o.status === "PENDING_PAYMENT");
      const syncResp = await req(`${PROD_BASE}/api/v1/orders/${pend.id}/sync-payment`, {
        method: "POST",
        token: rinaToken,
        body: { mock_action: "mark_paid" },
      });
      const afterOrd = await req(`${PROD_BASE}/api/v1/orders/${pend.id}`, { token: rinaToken });
      const mockBlocked = afterOrd.json?.data?.status === "PENDING_PAYMENT";
      results.prodMockMarkPaidBlocked = {
        passed: mockBlocked,
        detail: `syncStatus=${syncResp.status}, orderStatusAfter=${afterOrd.json?.data?.status}`,
      };
      console.log(`[${mockBlocked ? "PASS" : "FAIL"}] mock_action=mark_paid blocked in prod :: ${results.prodMockMarkPaidBlocked.detail}`);

      const err401 = await req(`${PROD_BASE}/api/v1/me`);
      const err404 = await req(`${PROD_BASE}/api/v1/products/tidak-ada`);
      const err422 = await req(`${PROD_BASE}/api/v1/auth/login`, { method: "POST", body: { identifier: "", password: "" } });
      const leakRe = /panic:|goroutine \d+|runtime error:|\.go:\d+|SQLSTATE|pq:/i;
      const noLeak = !leakRe.test(err401.text + err404.text + err422.text);
      results.prodErrorNoLeak = {
        passed: noLeak,
        detail: `statuses=${err401.status}/${err404.status}/${err422.status}, leak=${!noLeak}`,
      };
      console.log(`[${noLeak ? "PASS" : "FAIL"}] Production error hygiene :: ${results.prodErrorNoLeak.detail}`);

      // Real registered user OTP hash check + 6x wrong lock (429 OTP_MAX_ATTEMPTS)
      const ts = Date.now().toString().slice(-6);
      const wa = `0856${ts}77`;
      const reg = await req(`${PROD_BASE}/api/v1/auth/register`, {
        method: "POST",
        body: { full_name: "OTP Hash QA", username: `q3otp${ts}`, wa_number: wa, password: "Password123" },
      });
      const otpDbRow = psqlQuery(`SELECT LENGTH(otp_hash), (otp_hash ~ '^[0-9]{6}$') FROM wa_otps WHERE wa_number='62856${ts}77' ORDER BY created_at DESC LIMIT 1;`);
      const otpHashedOk = otpDbRow.endsWith("|f") && Number(otpDbRow.split("|")[0]) >= 32;
      const otpAttempts = [];
      for (let i = 0; i < 6; i++) {
        const vr = await req(`${PROD_BASE}/api/v1/auth/verify-wa-otp`, {
          method: "POST",
          body: { wa_number: wa, otp_code: "000000" },
        });
        otpAttempts.push(`${vr.status}:${vr.json?.errors?.[0]?.code || ""}`);
      }
      const afterLockReal = await req(`${PROD_BASE}/api/v1/auth/verify-wa-otp`, {
        method: "POST",
        body: { wa_number: wa, otp_code: "123456" },
      });
      const otpLockedOk = otpAttempts[5].startsWith("429:") && afterLockReal.status === 429;
      results.otpHashAndMaxAttempts = {
        passed: reg.status === 201 && otpHashedOk && otpLockedOk,
        detail: `reg=${reg.status}, otpHash=${otpDbRow}, attempts=${JSON.stringify(otpAttempts)}, realCodeAfterLock=${afterLockReal.status}:${afterLockReal.json?.errors?.[0]?.code || ""}`,
      };
      console.log(`[${results.otpHashAndMaxAttempts.passed ? "PASS" : "FAIL"}] OTP hash & 6x wrong lock :: ${results.otpHashAndMaxAttempts.detail}`);
    } finally {
      prodProc.kill("SIGKILL");
      await sleep(300);
    }
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {}
  }

  const allPassed = Object.values(results).every((r) => r.passed);
  const outPath = path.join(path.dirname(fileURLToPath(import.meta.url)), "q3c_prod_results.json");
  fs.writeFileSync(outPath, JSON.stringify({ timestamp: new Date().toISOString(), allPassed, results }, null, 2));
  console.log(`\nSaved report: ${outPath}`);
  console.log(`Q3C_OVERALL=${allPassed ? "PASS" : "FAIL"}`);
  process.exitCode = allPassed ? 0 : 1;
}

main().catch((err) => {
  console.error("Q3C gagal:", err);
  process.exit(1);
});
