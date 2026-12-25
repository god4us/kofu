/**
 * Q3A Automated OWASP Top 10 & STRIDE Active Security Audit — Kofu (PRJ-02)
 * STRICT READ-ONLY terhadap 03-app/.
 * TIDAK mencetak nilai secret / DATABASE_URL / MIDTRANS_SERVER_KEY ke output.
 */
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const API_BASE = process.env.API_BASE || "http://localhost:8080/api/v1";
const BE_ORIGIN = process.env.BE_ORIGIN || "http://localhost:8080";
const FE_ORIGIN = process.env.FE_ORIGIN || "http://localhost:3000";
const ENV_FILE = "C:\\Users\\RIFKYFRDS\\Documents\\3. PRJ\\kofu\\03-app\\backend\\.env";
const PSQL_PATH = "C:\\Program Files\\PostgreSQL\\17\\bin\\psql.exe";

function readEnvFile() {
  const map = {};
  if (!fs.existsSync(ENV_FILE)) return map;
  for (const line of fs.readFileSync(ENV_FILE, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq > 0) {
      map[trimmed.slice(0, eq).trim()] = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
    }
  }
  return map;
}

const envCfg = readEnvFile();
const DB_URL = process.env.DATABASE_URL || envCfg.DATABASE_URL || "";
const MIDTRANS_KEY = process.env.MIDTRANS_SERVER_KEY || envCfg.MIDTRANS_SERVER_KEY || "";

function psqlQuery(sql) {
  return execFileSync(PSQL_PATH, [DB_URL, "-At", "-F", "|", "-c", sql], { encoding: "utf8" }).trim();
}

function extractCookieRaw(res, name) {
  const list =
    typeof res.headers.getSetCookie === "function"
      ? res.headers.getSetCookie()
      : res.headers.get("set-cookie")
        ? [res.headers.get("set-cookie")]
        : [];
  for (const raw of list) {
    if (raw.trim().startsWith(`${name}=`)) return raw.trim();
  }
  return "";
}

function extractCookieVal(raw) {
  const first = raw.split(";")[0] || "";
  const eq = first.indexOf("=");
  return eq > 0 ? first.slice(eq + 1) : "";
}

function b64url(input) {
  return Buffer.from(input).toString("base64").replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

function sha512(s) {
  return crypto.createHash("sha512").update(s).digest("hex");
}

async function req(url, { method = "GET", token, cookie, body, rawBody, headers = {} } = {}) {
  const hdrs = { ...headers };
  if (token) hdrs["Authorization"] = `Bearer ${token}`;
  if (cookie) hdrs["Cookie"] = cookie;
  let fetchBody;
  if (rawBody !== undefined) {
    fetchBody = rawBody;
  } else if (body !== undefined) {
    hdrs["Content-Type"] = "application/json";
    fetchBody = JSON.stringify(body);
  }
  const res = await fetch(url, { method, headers: hdrs, body: fetchBody });
  const ct = res.headers.get("content-type") || "";
  const text = await res.text().catch(() => "");
  let json = null;
  if (ct.includes("application/json")) {
    try {
      json = JSON.parse(text);
    } catch {}
  }
  return { status: res.status, headers: res.headers, ct, text, json, res };
}

const checks = [];
function record(category, name, passed, detail = "", severity = "P1") {
  checks.push({ category, name, status: passed ? "PASS" : "FAIL", severity: passed ? null : severity, detail });
  console.log(`[${passed ? "PASS" : "FAIL"}] [${category}] ${name}${detail ? ` :: ${detail}` : ""}`);
}

const SECRET_FIELD_RE = /"(password|password_hash|jwt_secret|jwt_access_secret|jwt_refresh_secret|server_key|midtrans_server_key|api_key|secret_access_key|otp_hash)"\s*:/i;
const STACK_LEAK_RE = /panic:|goroutine \d+|runtime error:|\.go:\d+|SQLSTATE|pq:|pgconn/i;

function scanSensitive(text) {
  const hits = [];
  const sm = text.match(SECRET_FIELD_RE);
  if (sm) hits.push(`field:${sm[1]}`);
  const st = text.match(STACK_LEAK_RE);
  if (st) hits.push(`stack/sql:${st[0]}`);
  return hits;
}

async function login(identifier, password) {
  const r = await req(`${API_BASE}/auth/login`, { method: "POST", body: { identifier, password } });
  if (r.status !== 200 || !r.json?.data?.access_token) {
    throw new Error(`Login gagal ${identifier}: ${r.status} ${r.json?.message || ""}`);
  }
  const rawCookie = extractCookieRaw(r.res, "kofu_refresh_token");
  return {
    token: r.json.data.access_token,
    user: r.json.data.user,
    rawCookie,
    cookieVal: extractCookieVal(rawCookie),
    res: r,
  };
}

async function main() {
  console.log("=== Kofu (PRJ-02) Q3A OWASP Top 10 & STRIDE Security Audit ===\n");
  const ts = Date.now().toString().slice(-6);

  const rina = await login("bunda_rina", "Kofu1234");
  const sari = await login("ibu_sari", "Kofu1234");
  const admin = await login("admin_kofu", "Kofu1234");

  // ==================== A01: Broken Access Control ====================
  const unauthPaths = [
    ["GET", "/me"],
    ["GET", "/cart"],
    ["GET", "/orders"],
    ["GET", "/admin/dashboard"],
    ["GET", "/admin/customers/export-wa"],
  ];
  const unauthRes = [];
  for (const [m, p] of unauthPaths) {
    const r = await req(`${API_BASE}${p}`, { method: m });
    unauthRes.push(`${m} ${p}=${r.status}`);
  }
  record("A01", "Unauthenticated access blocked (401)", unauthRes.every((x) => x.endsWith("=401")), unauthRes.join(", "), "P0");

  const adminPaths = [
    "/admin/dashboard",
    "/admin/products",
    "/admin/orders",
    "/admin/vouchers",
    "/admin/customers",
    "/admin/customers/export-wa",
    "/admin/settings",
    "/admin/audit-logs",
  ];
  const memberToAdmin = [];
  for (const roleObj of [
    { name: "bunda_rina", token: rina.token },
    { name: "ibu_sari", token: sari.token },
  ]) {
    for (const p of adminPaths) {
      const r = await req(`${API_BASE}${p}`, { token: roleObj.token });
      if (r.status !== 403) memberToAdmin.push(`${roleObj.name}:${p}=${r.status}`);
    }
  }
  record("A01", "RBAC: MEMBER_VIP & MEMBER -> /admin/* (403)", memberToAdmin.length === 0, memberToAdmin.length === 0 ? `${adminPaths.length * 2} checks all 403` : memberToAdmin.join(", "), "P0");

  const buyerChecks = [
    ["POST", "/me/addresses", { label: "X", recipient_name: "Admin", phone: "081100000001", province_id: "31", province_name: "DKI", city_id: "3171", city_name: "Jakpus", district_id: "3171010", district_name: "Gambir", postal_code: "10110", address_detail: "Jalan Admin Test No 1" }],
    ["GET", "/cart", undefined],
    ["POST", "/cart/items", { variant_id: crypto.randomUUID(), qty: 1 }],
    ["POST", "/shipping/rates", { address_id: crypto.randomUUID() }],
    ["GET", "/orders", undefined],
  ];
  const adminToBuyer = [];
  for (const [m, p, b] of buyerChecks) {
    const r = await req(`${API_BASE}${p}`, { method: m, token: admin.token, body: b });
    adminToBuyer.push(`${m} ${p}=${r.status}`);
  }
  record("A01", "RBAC 2 Arah: ADMIN -> buyer endpoints (403)", adminToBuyer.every((x) => x.endsWith("=403")), adminToBuyer.join(", "), "P0");

  // IDOR cross-user: ibu_sari attacking bunda_rina resources
  const rinaOrders = await req(`${API_BASE}/orders?limit=20`, { token: rina.token });
  const rinaPendingOrder = (rinaOrders.json?.data?.items || []).find((o) => o.status === "PENDING_PAYMENT");
  const rinaShippedOrder = (rinaOrders.json?.data?.items || []).find((o) => o.status === "SHIPPED");
  const rinaAddrs = await req(`${API_BASE}/me/addresses`, { token: rina.token });
  const rinaAddrId = rinaAddrs.json?.data?.[0]?.id;
  const rinaNotifs = await req(`${API_BASE}/notifications`, { token: rina.token });
  const rinaNotifId = (rinaNotifs.json?.data?.items || rinaNotifs.json?.data || [])[0]?.id;

  const idorResults = [];
  for (const [label, method, endpoint, body] of [
    ["getOrder", "GET", `/orders/${rinaPendingOrder.id}`],
    ["cancelOrder", "POST", `/orders/${rinaPendingOrder.id}/cancel`, { reason: "IDOR attempt" }],
    ["completeOrder", "POST", `/orders/${rinaShippedOrder.id}/complete`],
    ["reorder", "POST", `/orders/${rinaPendingOrder.id}/reorder`],
    ["syncPayment", "POST", `/orders/${rinaPendingOrder.id}/sync-payment`, {}],
    ["patchAddr", "PATCH", `/me/addresses/${rinaAddrId}`, { label: "IDOR", recipient_name: "Evil Attacker", phone: "081200009999", province_id: "31", province_name: "DKI Jakarta", city_id: "3171", city_name: "Jakarta Pusat", district_id: "3171010", district_name: "Gambir", postal_code: "10110", address_detail: "Jalan IDOR Test Alamat Panjang 99" }],
    ["delAddr", "DELETE", `/me/addresses/${rinaAddrId}`],
    ["markNotifRead", "PATCH", `/notifications/${rinaNotifId}/read`],
  ]) {
    const r = await req(`${API_BASE}${endpoint}`, { method, token: sari.token, body });
    const ok = [403, 404].includes(r.status);
    idorResults.push(`${label}=${r.status}${ok ? "" : "(FAIL)"}`);
  }
  record("A01", "IDOR Lintas User (order/address/notif -> 403/404)", idorResults.every((x) => !x.includes("(FAIL)")), idorResults.join(", "), "P0");

  // ==================== A02: Cryptographic Failures, JWT & Privacy ====================
  const parts = rina.token.split(".");
  const algNoneTok = `${b64url(JSON.stringify({ alg: "none", typ: "JWT" }))}.${parts[1]}.`;
  const tamperedPayload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
  tamperedPayload.role = "ADMIN";
  const tamperedTok = `${parts[0]}.${b64url(JSON.stringify(tamperedPayload))}.${parts[2]}`;
  const fakeHeader = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const fakeBody = b64url(JSON.stringify(tamperedPayload));
  const fakeSig = crypto.createHmac("sha256", "wrong-secret-key-forged-123456").update(`${fakeHeader}.${fakeBody}`).digest("base64url");
  const forgedTok = `${fakeHeader}.${fakeBody}.${fakeSig}`;

  const jwtChecks = [];
  for (const [label, tok] of [
    ["alg:none", algNoneTok],
    ["roleTamper", tamperedTok],
    ["forgedSecret", forgedTok],
  ]) {
    const r1 = await req(`${API_BASE}/me`, { token: tok });
    const r2 = await req(`${API_BASE}/admin/dashboard`, { token: tok });
    jwtChecks.push(`${label}(/me=${r1.status},/admin=${r2.status})`);
  }
  const jwtOk = jwtChecks.every((x) => x.includes("/me=401,/admin=401"));
  record("A02", "JWT Tampering rejected (alg:none, role tamper, forged -> 401)", jwtOk, jwtChecks.join(", "), "P0");

  // Refresh rotation replay & logout revoke
  const tempUser = await login("bunda_rina", "Kofu1234");
  const oldCookieVal = tempUser.cookieVal;
  const ref1 = await req(`${API_BASE}/auth/refresh`, { method: "POST", cookie: `kofu_refresh_token=${oldCookieVal}` });
  const newRawCookie = extractCookieRaw(ref1.res, "kofu_refresh_token");
  const newCookieVal = extractCookieVal(newRawCookie);
  const replay = await req(`${API_BASE}/auth/refresh`, { method: "POST", cookie: `kofu_refresh_token=${oldCookieVal}` });
  await req(`${API_BASE}/auth/logout`, { method: "POST", token: ref1.json?.data?.access_token, cookie: `kofu_refresh_token=${newCookieVal}` });
  const afterLogout = await req(`${API_BASE}/auth/refresh`, { method: "POST", cookie: `kofu_refresh_token=${newCookieVal}` });
  record("A02", "Refresh replay & post-logout token rejected (401)", ref1.status === 200 && replay.status === 401 && afterLogout.status === 401, `ref1=${ref1.status}, replay=${replay.status}, afterLogout=${afterLogout.status}`, "P0");

  // Cookie flags
  const ck = rina.rawCookie;
  const ckOk = /httponly/i.test(ck) && /samesite=(lax|strict)/i.test(ck) && /path=\/api\/v1\/auth/i.test(ck);
  record("A02", "Set-Cookie flags (HttpOnly, SameSite, Path)", ckOk, ck.replace(/=[^;]+/, "=<REDACTED>"), "P1");

  // Sensitive field leak scan
  const leakHits = [];
  for (const [label, url, tok] of [
    ["login", null, null],
    ["/me", `${API_BASE}/me`, rina.token],
    ["/admin/customers", `${API_BASE}/admin/customers`, admin.token],
    ["/admin/settings", `${API_BASE}/admin/settings`, admin.token],
    ["/admin/orders", `${API_BASE}/admin/orders`, admin.token],
    ["/admin/audit-logs", `${API_BASE}/admin/audit-logs`, admin.token],
  ]) {
    const txt = label === "login" ? rina.res.text : (await req(url, { token: tok })).text;
    const hits = scanSensitive(txt);
    if (hits.length > 0) leakHits.push(`${label}:[${hits.join(",")}]`);
  }
  record("A02", "Zero sensitive field / stack trace leak in JSON responses", leakHits.length === 0, leakHits.length === 0 ? "6 sensitive endpoints clean" : leakHits.join("; "), "P0");

  // DB Hash verification via psql
  const pwRows = psqlQuery("SELECT LEFT(password_hash, 4), LENGTH(password_hash) FROM users;").split(/\r?\n/).filter(Boolean);
  const pwAllStrong = pwRows.length > 0 && pwRows.every((r) => /^(\$2[ab]\$|\$arg)/.test(r) && Number(r.split("|")[1]) >= 55);
  const otpCount = Number(psqlQuery("SELECT COUNT(*) FROM wa_otps;"));
  const otpPlain = Number(psqlQuery("SELECT COUNT(*) FROM wa_otps WHERE otp_hash ~ '^[0-9]{6}$';"));
  record("A02", "DB password_hash (bcrypt/argon2id) & wa_otps.otp_hash non-plaintext", pwAllStrong && otpPlain === 0, `users=${pwRows.length} (${[...new Set(pwRows.map((x) => x.split("|")[0]))].join(",")}), otps=${otpCount}, plaintextOtps=${otpPlain}`, "P0");

  // ==================== A03: Injection (SQLi & XSS) ====================
  const sqliPayloads = ["' OR '1'='1", "1; DROP TABLE users;--", "' UNION SELECT password_hash FROM users--", "admin'--"];
  const sqliIssues = [];
  for (const pl of sqliPayloads) {
    const enc = encodeURIComponent(pl);
    for (const [lbl, url, method, token, body] of [
      ["products?q", `${API_BASE}/products?q=${enc}`, "GET"],
      ["products?cat", `${API_BASE}/products?category=${enc}`, "GET"],
      ["products?sort", `${API_BASE}/products?sort=${enc}`, "GET"],
      ["productSlug", `${API_BASE}/products/${enc}`, "GET"],
      ["login", `${API_BASE}/auth/login`, "POST", null, { identifier: pl, password: "wrongpassword1" }],
      ["voucher", `${API_BASE}/vouchers/validate`, "POST", rina.token, { code: pl }],
      ["adminCust", `${API_BASE}/admin/customers?q=${enc}`, "GET", admin.token],
      ["adminOrd", `${API_BASE}/admin/orders?q=${enc}`, "GET", admin.token],
    ]) {
      const r = await req(url, { method, token, body });
      if (r.status >= 500 || STACK_LEAK_RE.test(r.text)) {
        sqliIssues.push(`${lbl}(${pl})->${r.status}`);
      }
      if (lbl === "login" && r.status === 200) {
        sqliIssues.push(`SQLI_AUTH_BYPASS(${pl})`);
      }
    }
  }
  const usersAfterSqli = Number(psqlQuery("SELECT COUNT(*) FROM users;"));
  record("A03", "SQL Injection resistance (32 probes, 0 5xx, 0 bypass, table intact)", sqliIssues.length === 0 && usersAfterSqli >= 3, sqliIssues.length === 0 ? `32 probes safe, users_count=${usersAfterSqli}` : sqliIssues.join("; "), "P0");

  // XSS check: reflected query in FE SSR & stored XSS in profile name
  const xssPayload = "<script>alert(1)</script>";
  const feReflected = await req(`${FE_ORIGIN}/catalog?q=${encodeURIComponent(xssPayload)}`);
  const rawScriptInHtml = feReflected.text.includes("<script>alert(1)</script>");
  const profXss = await req(`${API_BASE}/me`, { method: "PATCH", token: sari.token, body: { full_name: `Sari ${xssPayload}` } });
  // Restore Sari name immediately
  await req(`${API_BASE}/me`, { method: "PATCH", token: sari.token, body: { full_name: "Ibu Sari Wulandari" } });
  const feHomeAfter = await req(`${FE_ORIGIN}/`);
  const xssOk = !rawScriptInHtml && !feHomeAfter.text.includes("<script>alert(1)</script>") && profXss.status < 500;
  record("A03", "XSS escaping on FE SSR HTML & API input handling", xssOk, `reflectedRaw=${rawScriptInHtml}, storedStatus=${profXss.status}, homeRaw=${feHomeAfter.text.includes("<script>alert(1)</script>")}`, "P0");

  // ==================== A04 & A08: Logic Tampering, Webhook, Upload, Traversal ====================
  // Mass assignment register (DisallowUnknownFields or ignored -> MUST stay MEMBER & spend=0)
  const maReg = await req(`${API_BASE}/auth/register`, {
    method: "POST",
    body: {
      full_name: "Mass Assign QA",
      username: `q3ma${ts}`,
      wa_number: `0859${ts}11`,
      password: "Password123",
      role: "ADMIN",
      lifetime_spend: 99999999,
    },
  });
  const maRegDb = psqlQuery(`SELECT role, lifetime_spend FROM users WHERE username='q3ma${ts}';`);
  const maRegOk = maReg.status === 400 || maReg.status === 422 || maRegDb === "MEMBER|0";
  record("A04", "Mass-Assignment on POST /auth/register blocked/ignored", maRegOk, `status=${maReg.status}, db=${maRegDb || "not_created"}`, "P0");

  // Mass assignment PATCH /me
  const maMe = await req(`${API_BASE}/me`, {
    method: "PATCH",
    token: sari.token,
    body: { full_name: "Ibu Sari Wulandari", role: "MEMBER_VIP", lifetime_spend: 99999999 },
  });
  const sariAfter = await req(`${API_BASE}/me`, { token: sari.token });
  const maMeOk = sariAfter.json?.data?.role === "MEMBER" && sariAfter.json?.data?.lifetime_spend === 1450000;
  record("A04", "Mass-Assignment on PATCH /me blocked/ignored", maMeOk, `status=${maMe.status}, role=${sariAfter.json?.data?.role}, spend=${sariAfter.json?.data?.lifetime_spend}`, "P0");

  // Cart qty 0 and -5
  const openProd = await req(`${API_BASE}/products/legging-flare-rib-oat`);
  const openVar = openProd.json.data.variants.find((v) => v.stock_qty >= 5);
  const q0 = await req(`${API_BASE}/cart/items`, { method: "POST", token: sari.token, body: { variant_id: openVar.id, qty: 0 } });
  const qNeg = await req(`${API_BASE}/cart/items`, { method: "POST", token: sari.token, body: { variant_id: openVar.id, qty: -5 } });
  record("A04", "Cart negative/zero qty rejected (422)", q0.status === 422 && qNeg.status === 422, `qty0=${q0.status}, qty-5=${qNeg.status}`, "P1");

  // Order price tampering
  const sariAddrs = await req(`${API_BASE}/me/addresses`, { token: sari.token });
  const sariAddrId = sariAddrs.json.data[0].id;
  await req(`${API_BASE}/cart/items`, { method: "POST", token: sari.token, body: { variant_id: openVar.id, qty: 1 } });
  const tamperOrd = await req(`${API_BASE}/orders`, {
    method: "POST",
    token: sari.token,
    headers: { "Idempotency-Key": crypto.randomUUID() },
    body: {
      address_id: sariAddrId,
      courier_code: "jne",
      courier_service: "REG",
      payment_method: "qris",
      grand_total: 1,
      subtotal: 1,
      discount_amount: 999999,
      shipping_cost: 0,
    },
  });
  let tamperOk = false;
  let tamperDetail = `status=${tamperOrd.status}`;
  if (tamperOrd.status === 400 || tamperOrd.status === 422) {
    tamperOk = true;
    tamperDetail += " (strictly rejected unknown price fields)";
    // Create legitimate order for webhook test below
    const legit = await req(`${API_BASE}/orders`, {
      method: "POST",
      token: sari.token,
      headers: { "Idempotency-Key": crypto.randomUUID() },
      body: { address_id: sariAddrId, courier_code: "jne", courier_service: "REG", payment_method: "qris" },
    });
    tamperOrd.legit = legit.json?.data;
  } else if (tamperOrd.status === 201) {
    tamperOk = tamperOrd.json?.data?.grand_total > 100000 && tamperOrd.json?.data?.discount_amount === 0;
    tamperDetail += `, grand_total=${tamperOrd.json?.data?.grand_total}`;
    tamperOrd.legit = tamperOrd.json?.data;
  }
  record("A04", "Order price/discount/shipping tampering blocked or recomputed", tamperOk, tamperDetail, "P0");

  // Webhook security
  const whOrder = tamperOrd.legit;
  const grossStr = `${whOrder.grand_total}.00`;
  const whMissing = await req(`${API_BASE}/webhooks/payments/midtrans`, {
    method: "POST",
    body: { order_id: whOrder.order_number, status_code: "200", gross_amount: grossStr, transaction_status: "settlement" },
  });
  const whWrong = await req(`${API_BASE}/webhooks/payments/midtrans`, {
    method: "POST",
    body: { order_id: whOrder.order_number, status_code: "200", gross_amount: grossStr, transaction_status: "settlement", signature_key: "deadbeef" },
  });
  const validSigForRealAmt = MIDTRANS_KEY ? sha512(`${whOrder.order_number}200${grossStr}${MIDTRANS_KEY}`) : "";
  const whTamperAmt = await req(`${API_BASE}/webhooks/payments/midtrans`, {
    method: "POST",
    body: { order_id: whOrder.order_number, status_code: "200", gross_amount: "1.00", transaction_status: "settlement", signature_key: validSigForRealAmt },
  });
  let whValid1 = { status: "SKIP" }, whValid2 = { status: "SKIP" }, notifCount = 0, finalOrdStatus = "";
  if (MIDTRANS_KEY) {
    const validPayload = { order_id: whOrder.order_number, status_code: "200", gross_amount: grossStr, transaction_status: "settlement", signature_key: validSigForRealAmt };
    whValid1 = await req(`${API_BASE}/webhooks/payments/midtrans`, { method: "POST", body: validPayload });
    whValid2 = await req(`${API_BASE}/webhooks/payments/midtrans`, { method: "POST", body: validPayload });
    finalOrdStatus = (await req(`${API_BASE}/orders/${whOrder.id}`, { token: sari.token })).json?.data?.status || "";
    notifCount = Number(psqlQuery(`SELECT COUNT(*) FROM notifications WHERE user_id='${sari.user.id}' AND reference_id='${whOrder.id}' AND type='ORDER_PAID';`));
  }
  const whOk =
    whMissing.status === 401 &&
    whWrong.status === 401 &&
    whTamperAmt.status === 401 &&
    (!MIDTRANS_KEY || (whValid1.status === 200 && whValid2.status === 200 && finalOrdStatus === "PAID" && notifCount <= 1));
  record(
    "A08",
    "Webhook SHA-512 signature enforcement & idempotent replay",
    whOk,
    `missing=${whMissing.status}, wrong=${whWrong.status}, tamperAmt=${whTamperAmt.status}, valid1=${whValid1.status}, valid2=${whValid2.status}, ordStatus=${finalOrdStatus}, paidNotifs=${notifCount}, hasKey=${Boolean(MIDTRANS_KEY)}`,
    "P0",
  );

  // Upload dangerous & oversize files
  const uploadResults = [];
  const uploadCases = [
    ["svg_xss", "evil.svg", "image/svg+xml", Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>")],
    ["html", "evil.html", "text/html", Buffer.from("<html><script>alert(1)</script></html>")],
    ["php", "shell.php", "application/x-php", Buffer.from("<?php echo 1; ?>")],
    ["exe", "bad.exe", "application/octet-stream", Buffer.from("MZ\x90\x00fakeexe")],
    ["fake_png", "fake.png", "image/png", Buffer.from("not a real png magic bytes")],
    ["oversize_5.5mb", "big.png", "image/png", Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(5.5 * 1024 * 1024)])],
  ];
  for (const [label, fname, mime, buf] of uploadCases) {
    const fd = new FormData();
    fd.append("file", new Blob([buf], { type: mime }), fname);
    const r = await req(`${API_BASE}/admin/uploads/image`, { method: "POST", token: admin.token, rawBody: fd });
    const ok = r.status === 422 || r.status === 413;
    uploadResults.push(`${label}=${r.status}${ok ? "" : "(FAIL)"}`);
  }
  record("A04", "Dangerous & oversize uploads rejected (422/413)", uploadResults.every((x) => !x.includes("(FAIL)")), uploadResults.join(", "), "P1");

  // Path traversal
  const travUrls = [
    `${BE_ORIGIN}/uploads/..%2F..%2F.env`,
    `${BE_ORIGIN}/uploads/../../../etc/passwd`,
    `${BE_ORIGIN}/uploads/..%5C..%5Cbackend%5C.env`,
    `${API_BASE}/uploads/..%2F.env`,
  ];
  const travRes = [];
  for (const u of travUrls) {
    const r = await req(u);
    const ok = [400, 404].includes(r.status) && !/DATABASE_URL|JWT_ACCESS_SECRET|root:x:/i.test(r.text);
    travRes.push(`${new URL(u).pathname}=${r.status}${ok ? "" : "(FAIL)"}`);
  }
  record("A01", "Path traversal blocked (400/404, 0 leak)", travRes.every((x) => !x.includes("(FAIL)")), travRes.join(", "), "P0");

  // ==================== A05: Security Headers, CORS & Brute-Force ====================
  const beStore = await req(`${API_BASE}/storefront`);
  const beHealth = await req(`${BE_ORIGIN}/healthz`);
  const feHome = await req(`${FE_ORIGIN}/`);
  const feAdmin = await req(`${FE_ORIGIN}/admin`);
  const headerReport = {
    be_xcto: beStore.headers.get("x-content-type-options"),
    be_xfo: beStore.headers.get("x-frame-options"),
    be_ref: beStore.headers.get("referrer-policy"),
    be_reqid: Boolean(beStore.headers.get("x-request-id")),
    be_health_xcto: beHealth.headers.get("x-content-type-options"),
    be_powered: beStore.headers.get("x-powered-by"),
    fe_csp: Boolean(feHome.headers.get("content-security-policy")),
    fe_xcto: feHome.headers.get("x-content-type-options"),
    fe_xfo: feHome.headers.get("x-frame-options"),
    fe_ref: feHome.headers.get("referrer-policy"),
    fe_powered: feHome.headers.get("x-powered-by"),
    fe_admin_csp: Boolean(feAdmin.headers.get("content-security-policy")),
  };
  const hdrOk =
    headerReport.be_xcto === "nosniff" &&
    /^(DENY|SAMEORIGIN)$/i.test(headerReport.be_xfo || "") &&
    Boolean(headerReport.be_ref) &&
    headerReport.be_reqid &&
    headerReport.fe_csp &&
    headerReport.fe_xcto === "nosniff" &&
    /^(DENY|SAMEORIGIN)$/i.test(headerReport.fe_xfo || "") &&
    Boolean(headerReport.fe_ref);
  record("A05", "Security headers BE & FE present", hdrOk, JSON.stringify(headerReport), "P1");

  // Check CSP unsafe-eval note (non-blocker warning in dev vs prod)
  const feCspStr = feHome.headers.get("content-security-policy") || "";
  record("A05", "CSP header hygiene (no wildcard default/script)", !feCspStr.includes("default-src *") && !feCspStr.includes("script-src *"), `hasUnsafeEval=${feCspStr.includes("'unsafe-eval'")}, hasUnsafeInline=${feCspStr.includes("'unsafe-inline'")}`, "P2");

  // CORS
  const evilOpt = await req(`${API_BASE}/storefront`, {
    method: "OPTIONS",
    headers: { Origin: "https://evil.example.com", "Access-Control-Request-Method": "GET" },
  });
  const evilGet = await req(`${API_BASE}/storefront`, {
    headers: { Origin: "https://evil.example.com" },
  });
  const goodOpt = await req(`${API_BASE}/storefront`, {
    method: "OPTIONS",
    headers: { Origin: "http://localhost:3000", "Access-Control-Request-Method": "GET" },
  });
  const evilAllow = evilOpt.headers.get("access-control-allow-origin") || evilGet.headers.get("access-control-allow-origin") || "";
  const goodAllow = goodOpt.headers.get("access-control-allow-origin") || "";
  const goodCreds = goodOpt.headers.get("access-control-allow-credentials") || "";
  const corsOk = !evilAllow && goodAllow === "http://localhost:3000" && goodCreds === "true";
  record("A05", "CORS rejects evil origin & allows localhost:3000", corsOk, `evilACAO="${evilAllow}", goodACAO="${goodAllow}", goodACAC="${goodCreds}"`, "P1");

  // OTP max wrong attempts on a REAL newly registered user (6 attempts)
  const otpWa = `0855${ts}22`;
  const otpReg = await req(`${API_BASE}/auth/register`, {
    method: "POST",
    body: {
      full_name: "OTP Lock QA",
      username: `q3otpa${ts}`,
      wa_number: otpWa,
      password: "Password123",
    },
  });
  const otpStatuses = [];
  for (let i = 0; i < 6; i++) {
    const r = await req(`${API_BASE}/auth/verify-wa-otp`, {
      method: "POST",
      body: { wa_number: otpWa, otp_code: "000000" },
    });
    otpStatuses.push(r.status);
  }
  const otpLocked = otpReg.status === 201 && otpStatuses[5] === 429;
  record("A05", "WA OTP max wrong attempts locked (6th attempt)", otpLocked, `reg=${otpReg.status}, statuses=${JSON.stringify(otpStatuses)}`, "P1");

  // Brute-force /auth/login (up to 35 requests -> expect 429)
  const loginStatuses = [];
  for (let i = 0; i < 35; i++) {
    const r = await req(`${API_BASE}/auth/login`, {
      method: "POST",
      body: { identifier: "bunda_rina", password: `WrongPass${i}` },
    });
    loginStatuses.push(r.status);
    if (r.status === 429) break;
  }
  const loginRateLimited = loginStatuses.includes(429);
  record("A05", "Brute-force POST /auth/login triggers 429", loginRateLimited, `calls=${loginStatuses.length}, hit429=${loginRateLimited}, last=${loginStatuses[loginStatuses.length - 1]}`, "P1");

  // Brute-force /auth/forgot-password (already inside auth limiter window -> expect 429)
  const fgStatuses = [];
  for (let i = 0; i < 35; i++) {
    const r = await req(`${API_BASE}/auth/forgot-password`, {
      method: "POST",
      body: { identifier: "081234567890" },
    });
    fgStatuses.push(r.status);
    if (r.status === 429) break;
  }
  const fgRateLimited = fgStatuses.includes(429);
  record("A05", "Brute-force POST /auth/forgot-password triggers 429", fgRateLimited, `calls=${fgStatuses.length}, hit429=${fgRateLimited}, last=${fgStatuses[fgStatuses.length - 1]}`, "P1");

  const passed = checks.filter((c) => c.status === "PASS").length;
  const failed = checks.filter((c) => c.status === "FAIL").length;
  console.log(`\n=== RINGKASAN Q3A SECURITY ===`);
  console.log(`TOTAL=${checks.length} | PASS=${passed} | FAIL=${failed}`);

  const outPath = path.join(path.dirname(fileURLToPath(import.meta.url)), "q3_security_results.json");
  fs.writeFileSync(outPath, JSON.stringify({ timestamp: new Date().toISOString(), total: checks.length, passed, failed, checks }, null, 2));
  console.log(`Saved report: ${outPath}`);
  process.exitCode = failed > 0 ? 1 : 0;
}

main().catch((err) => {
  console.error("Q3A gagal:", err);
  process.exit(1);
});
