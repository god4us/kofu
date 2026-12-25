/**
 * Q2B Race Condition & DB Invariant Verification Suite — Kofu (PRJ-02)
 * Strict Read-Only terhadap 03-app/.
 *
 * Skenario:
 *  1. Multi-User Last-Stock Race (10 user berebut stok=3 dress-tunik-floral-sage 2T)
 *  2. Single-User Parallel Submit (8 request paralel, 8 Idempotency-Key berbeda, 1 cart)
 *  3. Double-Submit (8 request paralel, 1 Idempotency-Key sama)
 *  4. Concurrent Cancel (8 cancel paralel pada 1 order PENDING_PAYMENT -> anti double-restore)
 *  + Verifikasi langsung via psql terhadap invarian PostgreSQL.
 */
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const API_BASE = process.env.API_BASE || "http://localhost:8080/api/v1";
const PSQL_PATH =
  process.env.PSQL_PATH ||
  [
    "C:\\Program Files\\PostgreSQL\\17\\bin\\psql.exe",
    "C:\\Program Files\\PostgreSQL\\16\\bin\\psql.exe",
    "C:\\Program Files\\PostgreSQL\\15\\bin\\psql.exe",
  ].find((p) => fs.existsSync(p)) ||
  "psql";

const ENV_FILE = "C:\\Users\\RIFKYFRDS\\Documents\\3. PRJ\\kofu\\03-app\\backend\\.env";

function readDatabaseUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  const raw = fs.readFileSync(ENV_FILE, "utf8");
  for (const line of raw.split(/\r?\n/)) {
    const m = line.match(/^DATABASE_URL=(.+)$/);
    if (m) return m[1].trim().replace(/^["']|["']$/g, "");
  }
  throw new Error("DATABASE_URL tidak ditemukan di backend/.env");
}

function psqlQuery(dbUrl, sql) {
  return execFileSync(PSQL_PATH, [dbUrl, "-At", "-F", "|", "-c", sql], {
    encoding: "utf8",
  }).trim();
}

async function api(method, endpoint, { token, body, headers = {} } = {}) {
  const hdrs = { ...headers };
  if (token) hdrs["Authorization"] = `Bearer ${token}`;
  let fetchBody;
  if (body !== undefined) {
    hdrs["Content-Type"] = "application/json";
    fetchBody = JSON.stringify(body);
  }
  const t0 = performance.now();
  const res = await fetch(`${API_BASE}${endpoint}`, { method, headers: hdrs, body: fetchBody });
  const ms = Math.round(performance.now() - t0);
  const json = await res.json().catch(() => null);
  return { status: res.status, json, ms };
}

function countStatuses(list) {
  const map = {};
  for (const r of list) {
    map[r.status] = (map[r.status] || 0) + 1;
  }
  return map;
}

async function registerVerifiedUser(idx, ts) {
  const username = `q2race${ts}${idx}`;
  const wa = `0858${ts}${String(idx).padStart(2, "0")}`;
  const password = "Password123";
  const reg = await api("POST", "/auth/register", {
    body: {
      full_name: `Race User ${idx}`,
      username,
      wa_number: wa,
      password,
      wa_promo_opt_in: false,
    },
  });
  if (reg.status !== 201) {
    throw new Error(`Register ${username} gagal: ${reg.status} ${reg.json?.message}`);
  }
  const ver = await api("POST", "/auth/verify-wa-otp", {
    body: { wa_number: wa, otp_code: "123456" },
  });
  if (ver.status !== 200 || !ver.json?.data?.access_token) {
    throw new Error(`Verify ${username} gagal: ${ver.status} ${ver.json?.message}`);
  }
  const token = ver.json.data.access_token;
  const userId = ver.json.data.user.id;
  const addr = await api("POST", "/me/addresses", {
    token,
    body: {
      label: "Rumah Race",
      recipient_name: `Race User ${idx}`,
      phone: wa,
      province_id: "31",
      province_name: "DKI Jakarta",
      city_id: "3174",
      city_name: "Jakarta Selatan",
      district_id: "3174010",
      district_name: "Kebayoran Baru",
      postal_code: "12110",
      address_detail: "Jl. Pengujian Konkurensi No. 10",
      is_default: true,
    },
  });
  if (addr.status !== 201) {
    throw new Error(`Create address ${username} gagal: ${addr.status} ${addr.json?.message}`);
  }
  return { idx, username, userId, token, addressId: addr.json.data.id };
}

async function getVariant(slug, sizeLabel) {
  const r = await api("GET", `/products/${slug}`);
  if (r.status !== 200) throw new Error(`Get product ${slug} gagal: ${r.status}`);
  const v = (r.json?.data?.variants || []).find((x) => x.size_label === sizeLabel && x.stock_qty > 0);
  if (!v) throw new Error(`Variant ${slug} ${sizeLabel} tidak ditemukan / stok 0`);
  return v;
}

async function clearCart(token) {
  const c = await api("GET", "/cart", { token });
  for (const item of c.json?.data?.items || []) {
    await api("DELETE", `/cart/items/${item.variant_id}`, { token });
  }
}

async function main() {
  const dbUrl = readDatabaseUrl();
  console.log("=== Kofu (PRJ-02) Q2B Race Condition & DB Invariant Suite ===");
  console.log(`API  : ${API_BASE}`);
  console.log(`PSQL : ${PSQL_PATH}\n`);

  const ts = Date.now().toString().slice(-6);
  const report = {
    timestamp: new Date().toISOString(),
    scenarios: {},
    invariants: {},
    allPassed: true,
  };

  // Provision 10 fresh verified users (20 auth reqs total -> safely under 30/min limit)
  console.log("Provisioning 10 verified race users...");
  const users = [];
  for (let i = 0; i < 10; i++) {
    users.push(await registerVerifiedUser(i, ts));
  }
  console.log(`Provisioned ${users.length} users.\n`);

  // ============ SKENARIO 1: Multi-User Last-Stock Race ============
  const v1 = await getVariant("dress-tunik-floral-sage", "2T");
  const s1Before = v1.stock_qty; // expected 3
  console.log(`[S1] Variant dress-tunik-floral-sage 2T (${v1.sku}) stock_before=${s1Before}`);
  for (const u of users) {
    const add = await api("POST", "/cart/items", { token: u.token, body: { variant_id: v1.id, qty: 1 } });
    if (add.status !== 200) throw new Error(`S1 add cart ${u.username} gagal: ${add.status}`);
  }
  const s1Res = await Promise.all(
    users.map((u) =>
      api("POST", "/orders", {
        token: u.token,
        headers: { "Idempotency-Key": crypto.randomUUID() },
        body: {
          address_id: u.addressId,
          courier_code: "jne",
          courier_service: "REG",
          payment_method: "qris",
          notes: "Q2B S1 last-stock race",
        },
      }),
    ),
  );
  const s1Statuses = countStatuses(s1Res);
  const s1Created = s1Res.filter((r) => r.status === 201);
  const s15xx = s1Res.filter((r) => r.status >= 500).length;
  const s1After = Number(psqlQuery(dbUrl, `SELECT stock_qty FROM product_variants WHERE id='${v1.id}';`));
  const s1OrderedQty = Number(
    psqlQuery(
      dbUrl,
      `SELECT COALESCE(SUM(oi.qty),0) FROM order_items oi JOIN orders o ON o.id=oi.order_id WHERE oi.variant_id='${v1.id}' AND o.status='PENDING_PAYMENT' AND o.notes='Q2B S1 last-stock race';`,
    ),
  );
  const s1Pass = s1Created.length <= s1Before && s1OrderedQty === s1Created.length && s1After === s1Before - s1OrderedQty && s1After >= 0 && s15xx === 0;
  report.scenarios.s1_last_stock_race = {
    variantSku: v1.sku,
    variantId: v1.id,
    parallelRequests: users.length,
    stockBefore: s1Before,
    stockAfter: s1After,
    ordersCreated: s1Created.length,
    orderedQtyInDb: s1OrderedQty,
    statuses: s1Statuses,
    http5xx: s15xx,
    passed: s1Pass,
  };
  if (!s1Pass) report.allPassed = false;
  console.log(`[${s1Pass ? "PASS" : "FAIL"}] S1 Last-Stock Race :: created=${s1Created.length}, statuses=${JSON.stringify(s1Statuses)}, stock ${s1Before}->${s1After}, orderedQtyDB=${s1OrderedQty}, 5xx=${s15xx}\n`);

  // ============ SKENARIO 2: Single-User Parallel Submit (8 different Idempotency-Keys) ============
  const u2 = users[0];
  await clearCart(u2.token);
  const v2 = await getVariant("legging-flare-rib-rose", "4T");
  const s2Before = v2.stock_qty;
  await api("POST", "/cart/items", { token: u2.token, body: { variant_id: v2.id, qty: 1 } });
  const s2Res = await Promise.all(
    Array.from({ length: 8 }, () =>
      api("POST", "/orders", {
        token: u2.token,
        headers: { "Idempotency-Key": crypto.randomUUID() },
        body: {
          address_id: u2.addressId,
          courier_code: "jne",
          courier_service: "REG",
          payment_method: "qris",
          notes: "Q2B S2 single-user parallel",
        },
      }),
    ),
  );
  const s2Statuses = countStatuses(s2Res);
  const s2Created = s2Res.filter((r) => r.status === 201);
  const s25xx = s2Res.filter((r) => r.status >= 500).length;
  const s2After = Number(psqlQuery(dbUrl, `SELECT stock_qty FROM product_variants WHERE id='${v2.id}';`));
  const s2OrderCountDb = Number(
    psqlQuery(
      dbUrl,
      `SELECT COUNT(*) FROM orders WHERE user_id='${u2.userId}' AND notes='Q2B S2 single-user parallel';`,
    ),
  );
  const s2Pass = s2Created.length === 1 && s2OrderCountDb === 1 && s2After === s2Before - 1 && s25xx === 0;
  report.scenarios.s2_single_user_parallel_diff_keys = {
    variantSku: v2.sku,
    variantId: v2.id,
    parallelRequests: 8,
    stockBefore: s2Before,
    stockAfter: s2After,
    ordersCreatedHttp: s2Created.length,
    orderRowsInDb: s2OrderCountDb,
    statuses: s2Statuses,
    http5xx: s25xx,
    passed: s2Pass,
  };
  if (!s2Pass) report.allPassed = false;
  console.log(`[${s2Pass ? "PASS" : "FAIL"}] S2 Single-User Parallel (8 keys) :: created=${s2Created.length}, dbRows=${s2OrderCountDb}, statuses=${JSON.stringify(s2Statuses)}, stock ${s2Before}->${s2After}, 5xx=${s25xx}\n`);

  // ============ SKENARIO 3: Double-Submit (8 SAME Idempotency-Key) ============
  const u3 = users[1];
  await clearCart(u3.token);
  const v3 = await getVariant("celana-baggy-yuka-sand", "2T");
  const s3Before = v3.stock_qty;
  const sharedKey = crypto.randomUUID();
  await api("POST", "/cart/items", { token: u3.token, body: { variant_id: v3.id, qty: 1 } });
  const s3Res = await Promise.all(
    Array.from({ length: 8 }, () =>
      api("POST", "/orders", {
        token: u3.token,
        headers: { "Idempotency-Key": sharedKey },
        body: {
          address_id: u3.addressId,
          courier_code: "jne",
          courier_service: "REG",
          payment_method: "qris",
          notes: "Q2B S3 same idempotency key",
        },
      }),
    ),
  );
  const s3Statuses = countStatuses(s3Res);
  const s3OkIds = [...new Set(s3Res.filter((r) => [200, 201].includes(r.status)).map((r) => r.json?.data?.id).filter(Boolean))];
  const s35xx = s3Res.filter((r) => r.status >= 500).length;
  const s3After = Number(psqlQuery(dbUrl, `SELECT stock_qty FROM product_variants WHERE id='${v3.id}';`));
  const s3OrderCountDb = Number(
    psqlQuery(
      dbUrl,
      `SELECT COUNT(*) FROM orders WHERE user_id='${u3.userId}' AND notes='Q2B S3 same idempotency key';`,
    ),
  );
  const s3Pass = s3OkIds.length === 1 && s3OrderCountDb === 1 && s3After === s3Before - 1 && s35xx === 0;
  report.scenarios.s3_double_submit_same_key = {
    variantSku: v3.sku,
    variantId: v3.id,
    idempotencyKey: sharedKey,
    parallelRequests: 8,
    stockBefore: s3Before,
    stockAfter: s3After,
    uniqueOrderIdsReturned: s3OkIds,
    orderRowsInDb: s3OrderCountDb,
    statuses: s3Statuses,
    http5xx: s35xx,
    passed: s3Pass,
  };
  if (!s3Pass) report.allPassed = false;
  console.log(`[${s3Pass ? "PASS" : "FAIL"}] S3 Double-Submit (same key) :: uniqueIds=${s3OkIds.length}, dbRows=${s3OrderCountDb}, statuses=${JSON.stringify(s3Statuses)}, stock ${s3Before}->${s3After}, 5xx=${s35xx}\n`);

  // ============ SKENARIO 4: Concurrent Cancel (Anti Double-Restore Stok) ============
  const u4 = users[2];
  await clearCart(u4.token);
  const v4 = await getVariant("legging-flare-rib-oat", "4T");
  const s4InitialStock = v4.stock_qty;
  const cancelQty = 2;
  await api("POST", "/cart/items", { token: u4.token, body: { variant_id: v4.id, qty: cancelQty } });
  const ord4 = await api("POST", "/orders", {
    token: u4.token,
    headers: { "Idempotency-Key": crypto.randomUUID() },
    body: {
      address_id: u4.addressId,
      courier_code: "jne",
      courier_service: "REG",
      payment_method: "qris",
      notes: "Q2B S4 concurrent cancel",
    },
  });
  if (ord4.status !== 201) throw new Error(`S4 create order gagal: ${ord4.status} ${ord4.json?.message}`);
  const ord4Id = ord4.json.data.id;
  const s4StockBeforeCancel = Number(psqlQuery(dbUrl, `SELECT stock_qty FROM product_variants WHERE id='${v4.id}';`));
  const s4Res = await Promise.all(
    Array.from({ length: 8 }, () =>
      api("POST", `/orders/${ord4Id}/cancel`, {
        token: u4.token,
        body: { reason: "Q2B S4 concurrent cancel test" },
      }),
    ),
  );
  const s4Statuses = countStatuses(s4Res);
  const s4Ok = s4Res.filter((r) => r.status === 200).length;
  const s45xx = s4Res.filter((r) => r.status >= 500).length;
  const s4StockAfterCancel = Number(psqlQuery(dbUrl, `SELECT stock_qty FROM product_variants WHERE id='${v4.id}';`));
  const s4Pass = s4Ok === 1 && s4StockAfterCancel === s4StockBeforeCancel + cancelQty && s4StockAfterCancel === s4InitialStock && s45xx === 0;
  report.scenarios.s4_concurrent_cancel = {
    variantSku: v4.sku,
    variantId: v4.id,
    orderId: ord4Id,
    orderQty: cancelQty,
    parallelRequests: 8,
    initialStock: s4InitialStock,
    stockBeforeCancel: s4StockBeforeCancel,
    stockAfterCancel: s4StockAfterCancel,
    cancel200Count: s4Ok,
    statuses: s4Statuses,
    http5xx: s45xx,
    passed: s4Pass,
  };
  if (!s4Pass) report.allPassed = false;
  console.log(`[${s4Pass ? "PASS" : "FAIL"}] S4 Concurrent Cancel (8x) :: ok200=${s4Ok}, statuses=${JSON.stringify(s4Statuses)}, stock ${s4StockBeforeCancel}->${s4StockAfterCancel} (initial=${s4InitialStock}), 5xx=${s45xx}\n`);

  // ============ DIRECT PSQL DB INVARIANT QUERIES ============
  const negStock = Number(psqlQuery(dbUrl, "SELECT COUNT(*) AS negative_stock_rows FROM product_variants WHERE stock_qty < 0;"));
  const dupIdem = Number(
    psqlQuery(
      dbUrl,
      "SELECT COUNT(*) AS duplicate_idem FROM (SELECT user_id, key FROM idempotency_keys GROUP BY user_id, key HAVING COUNT(*) > 1) t;",
    ),
  );
  const orphanItems = Number(
    psqlQuery(
      dbUrl,
      "SELECT COUNT(*) AS orphan_order_items FROM order_items oi LEFT JOIN orders o ON o.id = oi.order_id WHERE o.id IS NULL;",
    ),
  );
  const reconciliation = psqlQuery(
    dbUrl,
    `SELECT pv.sku, pv.stock_qty, COALESCE(SUM(CASE WHEN o.notes LIKE 'Q2B %' AND o.status='PENDING_PAYMENT' THEN oi.qty ELSE 0 END),0) AS q2_reserved_qty, COALESCE(SUM(CASE WHEN o.notes LIKE 'Q2B %' AND o.status='CANCELLED' THEN oi.qty ELSE 0 END),0) AS q2_cancelled_qty FROM product_variants pv LEFT JOIN order_items oi ON oi.variant_id = pv.id LEFT JOIN orders o ON o.id = oi.order_id WHERE pv.id IN ('${v1.id}','${v2.id}','${v3.id}','${v4.id}') GROUP BY pv.sku, pv.stock_qty ORDER BY pv.sku;`,
  );

  const invPass = negStock === 0 && dupIdem === 0 && orphanItems === 0;
  if (!invPass) report.allPassed = false;
  report.invariants = {
    negative_stock_rows: negStock,
    duplicate_idem: dupIdem,
    orphan_order_items: orphanItems,
    reconciliation_rows: reconciliation ? reconciliation.split(/\r?\n/).filter(Boolean) : [],
    passed: invPass,
  };

  console.log("=== PSQL DB INVARIANT CHECK ===");
  console.log(`negative_stock_rows : ${negStock}`);
  console.log(`duplicate_idem      : ${dupIdem}`);
  console.log(`orphan_order_items  : ${orphanItems}`);
  console.log("reconciliation (sku|stock_after|q2_reserved_qty|q2_cancelled_qty):");
  for (const line of report.invariants.reconciliation_rows) console.log("  " + line);

  const outPath = path.join(path.dirname(fileURLToPath(import.meta.url)), "q2_concurrency_results.json");
  fs.writeFileSync(outPath, JSON.stringify(report, null, 2));
  console.log(`\nSaved report: ${outPath}`);
  console.log(`OVERALL=${report.allPassed ? "PASS" : "FAIL"}`);
  process.exitCode = report.allPassed ? 0 : 1;
}

main().catch((err) => {
  console.error("Q2B gagal:", err);
  process.exit(1);
});
