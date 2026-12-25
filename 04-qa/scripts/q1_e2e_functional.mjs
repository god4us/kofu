/**
 * Q1A Functional E2E Live Test Suite — Kofu (PRJ-02)
 * Read-only terhadap 03-app/. Menjalankan TC-001 s.d. TC-040 terhadap server live:
 *   Backend : http://localhost:8080/api/v1
 *   Frontend: http://localhost:3000 (sanity check)
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const API_BASE = process.env.API_BASE || "http://localhost:8080/api/v1";
const results = [];
const observedErrors = new Map(); // status -> sample envelope checks

function extractCookie(res, name) {
  const list =
    typeof res.headers.getSetCookie === "function"
      ? res.headers.getSetCookie()
      : res.headers.get("set-cookie")
        ? [res.headers.get("set-cookie")]
        : [];
  for (const raw of list) {
    const first = raw.split(";")[0].trim();
    const eq = first.indexOf("=");
    if (eq > 0 && first.slice(0, eq) === name) {
      return first.slice(eq + 1);
    }
  }
  return null;
}

async function api(method, endpoint, { token, cookie, body, headers = {}, rawBody } = {}) {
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
  const t0 = performance.now();
  const res = await fetch(`${API_BASE}${endpoint}`, {
    method,
    headers: hdrs,
    body: fetchBody,
  });
  const ms = Math.round(performance.now() - t0);
  const ct = res.headers.get("content-type") || "";
  const reqId = res.headers.get("x-request-id") || "";
  let json = null;
  let text = "";
  if (ct.includes("application/json")) {
    json = await res.json().catch(() => null);
  } else {
    text = await res.text().catch(() => "");
  }

  // Track error envelopes for TC-040
  if (res.status >= 400) {
    const isUniform =
      json &&
      typeof json === "object" &&
      json.success === false &&
      typeof json.message === "string" &&
      "data" in json &&
      "errors" in json &&
      Boolean(reqId);
    const hasStackLeak =
      /panic:|goroutine \d+|runtime error:|\.go:\d+/i.test(JSON.stringify(json ?? text));
    const arr = observedErrors.get(res.status) || [];
    arr.push({
      method,
      endpoint,
      status: res.status,
      hasReqId: Boolean(reqId),
      isUniform: Boolean(isUniform),
      hasStackLeak,
      message: json?.message ?? text.slice(0, 120),
      codes: Array.isArray(json?.errors) ? json.errors.map((e) => e.code) : [],
    });
    observedErrors.set(res.status, arr);
  }

  return { status: res.status, headers: res.headers, reqId, json, text, ms, res, ct };
}

function record(tc, title, passed, detail = "") {
  results.push({ tc, title, status: passed ? "PASS" : "FAIL", detail });
  const icon = passed ? "[PASS]" : "[FAIL]";
  console.log(`${icon} ${tc} — ${title}${detail ? ` :: ${detail}` : ""}`);
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

async function runTest(tc, title, fn) {
  try {
    const detail = await fn();
    record(tc, title, true, detail || "");
  } catch (err) {
    record(tc, title, false, err?.message || String(err));
  }
}

async function login(identifier, password) {
  const r = await api("POST", "/auth/login", { body: { identifier, password } });
  if (r.status !== 200 || !r.json?.data?.access_token) {
    throw new Error(`Login gagal untuk ${identifier}: HTTP ${r.status} ${r.json?.message || r.text}`);
  }
  return {
    token: r.json.data.access_token,
    user: r.json.data.user,
    refreshCookie: extractCookie(r.res, "kofu_refresh_token"),
    res: r,
  };
}

// Shared state
const ts = Date.now().toString().slice(-6);
const newUser = {
  full_name: "Uji QA Kofu",
  username: `qa_user_${ts}`,
  wa_input: `085711${ts}`,
  wa_norm: `6285711${ts}`,
  password: "Password123",
  new_password: "NewPassword456",
};
let newUserToken = "";
let newUserCookie = "";
let rina = null;
let sari = null;
let admin = null;
let sariNewAddressId = "";
let vipEarlyVariantId = "";
let comingSoonVariantId = "";
let outOfStockVariantId = "";
let openVariantId = "";
let openVariantAltId = "";
let openProductInitialStock = 0;
let createdOrderId = "";
let createdOrderNumber = "";
let rinaAddressId = "";
let rinaShippedOrderId = "";
let rinaShippedOrderVersion = 1;
let rinaPendingOrderId = "";
let sariShippedOrderId = "";
let createdProductId = "";

console.log("=== Kofu (PRJ-02) Q1A Functional E2E Live Suite ===");
console.log(`Target API: ${API_BASE}\n`);

// --- AUTH & WA OTP (TC-001..TC-005) ---
await runTest("TC-001", "Register akun baru (normalisasi 08xxx -> 628xxx)", async () => {
  const r = await api("POST", "/auth/register", {
    body: {
      full_name: newUser.full_name,
      username: newUser.username,
      wa_number: newUser.wa_input,
      password: newUser.password,
      wa_promo_opt_in: true,
    },
  });
  assert(r.status === 201, `Expected 201, got ${r.status} (${r.json?.message})`);
  assert(r.json?.data?.wa_number === newUser.wa_norm, `Expected wa_number=${newUser.wa_norm}, got ${r.json?.data?.wa_number}`);
  assert(Boolean(r.reqId), "Missing X-Request-ID header");
  return `201, wa_number=${r.json.data.wa_number}, reqId=${r.reqId}`;
});

await runTest("TC-002", "Gagal login sebelum verifikasi WA OTP (403)", async () => {
  const r = await api("POST", "/auth/login", {
    body: { identifier: newUser.username, password: newUser.password },
  });
  assert(r.status === 403, `Expected 403, got ${r.status} (${r.json?.message})`);
  return `403 ${r.json?.errors?.[0]?.code || ""}`;
});

await runTest("TC-003", "Resend OTP <60s (429) & Verify OTP 123456 (200)", async () => {
  // Check both 'REGISTER_VERIFY' (openapi) and 'REGISTER' (code)
  const rResendOpenApi = await api("POST", "/auth/resend-otp", {
    body: { wa_number: newUser.wa_input, purpose: "REGISTER_VERIFY" },
  });
  let resendStatus = rResendOpenApi.status;
  let resendNote = `purpose=REGISTER_VERIFY->${rResendOpenApi.status}`;
  if (rResendOpenApi.status !== 429) {
    const rResendCode = await api("POST", "/auth/resend-otp", {
      body: { wa_number: newUser.wa_input, purpose: "REGISTER" },
    });
    resendStatus = rResendCode.status;
    resendNote += `, purpose=REGISTER->${rResendCode.status}`;
  }
  const rVerify = await api("POST", "/auth/verify-wa-otp", {
    body: { wa_number: newUser.wa_input, otp_code: "123456" },
  });
  assert(rVerify.status === 200, `Verify OTP expected 200, got ${rVerify.status} (${rVerify.json?.message})`);
  assert(rVerify.json?.data?.user?.status === "ACTIVE", `Expected status ACTIVE, got ${rVerify.json?.data?.user?.status}`);
  newUserToken = rVerify.json.data.access_token;
  newUserCookie = extractCookie(rVerify.res, "kofu_refresh_token");
  assert(Boolean(newUserCookie), "Refresh cookie kofu_refresh_token tidak ditemukan");
  assert(resendStatus === 429, `Expected resend cooldown 429, got ${resendNote}`);
  assert(rResendOpenApi.status === 429, `Spec mismatch openapi.yaml: ${resendNote}`);
  return `${resendNote}, verify=200 ACTIVE`;
});

await runTest("TC-004", "Login via username & WA + refresh cookie rotation", async () => {
  const byUser = await login(newUser.username, newUser.password);
  const byWa = await login(newUser.wa_input, newUser.password);
  assert(byUser.user.id === byWa.user.id, "ID user berbeda antara login username vs WA");
  const ref = await api("POST", "/auth/refresh", {
    cookie: `kofu_refresh_token=${byWa.refreshCookie}`,
  });
  assert(ref.status === 200, `Refresh expected 200, got ${ref.status} (${ref.json?.message})`);
  const rotatedCookie = extractCookie(ref.res, "kofu_refresh_token");
  assert(rotatedCookie && rotatedCookie !== byWa.refreshCookie, "Refresh cookie tidak dirotasi");
  newUserToken = ref.json.data.access_token;
  newUserCookie = rotatedCookie;
  return `login(username)=200, login(WA)=200, refresh=200 rotated=true`;
});

await runTest("TC-005", "Forgot/Reset password via OTP & logout revoke refresh", async () => {
  const fg = await api("POST", "/auth/forgot-password", {
    body: { identifier: newUser.wa_input },
  });
  assert(fg.status === 200, `Forgot password expected 200, got ${fg.status} (${fg.json?.message})`);
  const rst = await api("POST", "/auth/reset-password", {
    body: { wa_number: newUser.wa_input, otp_code: "123456", new_password: newUser.new_password },
  });
  assert(rst.status === 200, `Reset password expected 200, got ${rst.status} (${rst.json?.message})`);
  const relogin = await login(newUser.username, newUser.new_password);
  const oldRefAfterReset = await api("POST", "/auth/refresh", {
    cookie: `kofu_refresh_token=${newUserCookie}`,
  });
  assert(oldRefAfterReset.status === 401, `Old refresh token after reset expected 401, got ${oldRefAfterReset.status}`);
  const out = await api("POST", "/auth/logout", {
    token: relogin.token,
    cookie: `kofu_refresh_token=${relogin.refreshCookie}`,
  });
  assert(out.status === 200, `Logout expected 200, got ${out.status}`);
  const afterLogoutRef = await api("POST", "/auth/refresh", {
    cookie: `kofu_refresh_token=${relogin.refreshCookie}`,
  });
  assert(afterLogoutRef.status === 401, `Refresh after logout expected 401, got ${afterLogoutRef.status}`);
  return "forgot=200, reset=200, oldRefresh=401, logout=200, postLogoutRefresh=401";
});

// Login seed accounts
rina = await login("bunda_rina", "Kofu1234");
sari = await login("ibu_sari", "Kofu1234");
admin = await login("admin_kofu", "Kofu1234");

// --- PROFIL & ALAMAT (TC-006..TC-008) ---
await runTest("TC-006", "GET/PATCH /me & cek EXP tracker ibu_sari", async () => {
  const me = await api("GET", "/me", { token: sari.token });
  assert(me.status === 200, `GET /me expected 200, got ${me.status}`);
  assert(me.json.data.lifetime_spend === 1450000, `Expected spend 1450000, got ${me.json.data.lifetime_spend}`);
  assert(me.json.data.vip_threshold_amount === 2500000, `Expected threshold 2500000, got ${me.json.data.vip_threshold_amount}`);
  const patch = await api("PATCH", "/me", {
    token: sari.token,
    body: { full_name: "Ibu Sari QA", wa_promo_opt_in: false },
  });
  assert(patch.status === 200 && patch.json.data.full_name === "Ibu Sari QA" && patch.json.data.wa_promo_opt_in === false, "PATCH /me tidak tersimpan");
  // restore
  await api("PATCH", "/me", {
    token: sari.token,
    body: { full_name: "Ibu Sari Wulandari", wa_promo_opt_in: true },
  });
  return `spend=${me.json.data.lifetime_spend}/${me.json.data.vip_threshold_amount}, pct=${me.json.data.vip_progress_percent}%`;
});

await runTest("TC-007", "Tambah alamat is_default=true (hanya 1 default)", async () => {
  const created = await api("POST", "/me/addresses", {
    token: sari.token,
    body: {
      label: "Kantor QA",
      recipient_name: "Sari Wulandari",
      phone: "081298765432",
      province_id: "31",
      province_name: "DKI Jakarta",
      city_id: "3171",
      city_name: "Jakarta Pusat",
      district_id: "3171010",
      district_name: "Gambir",
      postal_code: "10110",
      address_detail: "Jl. Medan Merdeka Barat No. 1",
      is_default: true,
    },
  });
  assert(created.status === 201, `POST /me/addresses expected 201, got ${created.status} (${created.json?.message})`);
  sariNewAddressId = created.json.data.id;
  const list = await api("GET", "/me/addresses", { token: sari.token });
  const defaults = (list.json?.data || []).filter((a) => a.is_default);
  assert(defaults.length === 1 && defaults[0].id === sariNewAddressId, `Expected exactly 1 default (${sariNewAddressId}), got ${defaults.length}`);
  return `total=${list.json.data.length}, defaultCount=${defaults.length}`;
});

await runTest("TC-008", "Isolasi kepemilikan alamat antar user (IDOR 403/404)", async () => {
  const patch = await api("PATCH", `/me/addresses/${sariNewAddressId}`, {
    token: rina.token,
    body: {
      label: "Hack",
      recipient_name: "Hacker",
      phone: "081200001111",
      province_id: "31",
      province_name: "DKI Jakarta",
      city_id: "3171",
      city_name: "Jakarta Pusat",
      district_id: "3171010",
      district_name: "Gambir",
      postal_code: "10110",
      address_detail: "Jalan Uji Isolasi Kepemilikan Alamat No 99",
      is_default: false,
    },
  });
  const del = await api("DELETE", `/me/addresses/${sariNewAddressId}`, { token: rina.token });
  assert([403, 404].includes(patch.status), `PATCH address IDOR expected 403/404, got ${patch.status}`);
  assert([403, 404].includes(del.status), `DELETE address IDOR expected 403/404, got ${del.status}`);
  return `PATCH=${patch.status}, DELETE=${del.status}`;
});

// --- STOREFRONT, KATALOG, PDP & TIERED DROP (TC-009..TC-016) ---
await runTest("TC-009", "Storefront home: 3 banner aktif & 3 baris beranda", async () => {
  const r = await api("GET", "/storefront/home");
  assert(r.status === 200, `Expected 200, got ${r.status}`);
  const d = r.json.data;
  const banners = d.banners || [];
  const rows = [
    d.new_vip_releases || [],
    d.featured_products || [],
    d.clearance_products || [],
  ];
  assert(banners.length === 3, `Expected 3 active banners, got ${banners.length}`);
  assert(rows.every((arr) => Array.isArray(arr) && arr.length > 0), `Expected 3 populated rows, got keys=${Object.keys(d).join(",")}, counts=${rows.map((x) => x.length).join("/")}`);
  assert(Boolean(d.server_time), "Missing server_time");
  return `banners=${banners.length}, rows(new_vip/featured/clearance)=${rows.map((x) => x.length).join("/")}`;
});

await runTest("TC-010", "Katalog harga reguler vs VIP & metadata images/colors", async () => {
  const guest = await api("GET", "/products?limit=20");
  const vip = await api("GET", "/products?limit=20", { token: rina.token });
  assert(guest.status === 200 && vip.status === 200, `Expected 200/200, got ${guest.status}/${vip.status}`);
  const gItems = guest.json.data.items || guest.json.data || [];
  const vItems = vip.json.data.items || vip.json.data || [];
  assert(gItems.length >= 10, `Expected >=10 seeded products, got ${gItems.length}`);
  const gSample = gItems.find((p) => p.slug === "legging-flare-rib-oat");
  const vSample = vItems.find((p) => p.slug === "legging-flare-rib-oat");
  assert(gSample && vSample, "Produk legging-flare-rib-oat tidak ditemukan di katalog");
  assert(Array.isArray(gSample.images) && gSample.images.length >= 2, `images kurang di katalog: ${JSON.stringify(gSample.images?.length)}`);
  const gPrice = gSample.effective_price ?? gSample.min_price ?? gSample.price_regular;
  const vPrice = vSample.effective_price ?? vSample.min_price_vip ?? vSample.price_vip;
  assert(gPrice !== vPrice || vSample.display_price < gSample.display_price || (vSample.is_vip_price === true && gSample.is_vip_price === false), `Harga VIP vs guest perlu dicek: guest=${JSON.stringify({ gPrice, display: gSample.display_price, reg: gSample.min_price_regular, vip: gSample.min_price_vip, isVip: gSample.applied_tier })}, vip=${JSON.stringify({ vPrice, display: vSample.display_price, isVip: vSample.applied_tier })}`);
  return `count=${gItems.length}, guestKeys=${Object.keys(gSample).slice(0, 12).join(",")}, g=${gSample.display_price ?? gSample.price_regular}, v=${vSample.display_price ?? vSample.price_vip}`;
});

await runTest("TC-011", "PDP multi-foto (1-5), 3 related_products & size_guide", async () => {
  const r = await api("GET", "/products/legging-flare-rib-oat");
  assert(r.status === 200, `Expected 200, got ${r.status}`);
  const p = r.json.data;
  assert(Array.isArray(p.images) && p.images.length >= 1 && p.images.length <= 5, `images count=${p.images?.length}`);
  assert(p.images.every((im) => Boolean(im.alt_text)), "Ada image tanpa alt_text");
  assert(Array.isArray(p.related_products) && p.related_products.length <= 3 && p.related_products.length >= 1, `related_products=${p.related_products?.length}`);
  assert(Boolean(p.size_guide), "size_guide tidak terlampir");
  openVariantId = p.variants.find((v) => v.stock_qty >= 5)?.id || "";
  openVariantAltId = p.variants.find((v) => v.stock_qty >= 5 && v.id !== openVariantId)?.id || "";
  openProductInitialStock = p.variants.find((v) => v.id === openVariantId)?.stock_qty || 0;
  return `images=${p.images.length}, related=${p.related_products.length}, size_guide=${p.size_guide?.name || "ok"}, openVarStock=${openProductInitialStock}`;
});

await runTest("TC-012", "PDP slug tidak ditemukan (404)", async () => {
  const r = await api("GET", "/products/slug-yang-tidak-ada-999");
  assert(r.status === 404, `Expected 404, got ${r.status}`);
  return `404 ${r.json?.errors?.[0]?.code || ""}`;
});

// Gather variant IDs for VIP early, coming soon, out of stock
const vipEarlyPdp = await api("GET", "/products/kemeja-ruffle-muslin-nara");
vipEarlyVariantId = vipEarlyPdp.json?.data?.variants?.find((v) => v.stock_qty > 0)?.id || "";
const comingSoonPdp = await api("GET", "/products/jaket-fleece-cozy-sage");
comingSoonVariantId = comingSoonPdp.json?.data?.variants?.[0]?.id || "";
const oosPdp = await api("GET", "/products/tunik-smock-ruffle-blush");
outOfStockVariantId = oosPdp.json?.data?.variants?.[0]?.id || "";

await runTest("TC-013", "VIP Early Access: bunda_rina (MEMBER_VIP) boleh add-to-cart", async () => {
  const r = await api("POST", "/cart/items", {
    token: rina.token,
    body: { variant_id: vipEarlyVariantId, qty: 1 },
  });
  assert(r.status === 200, `Expected 200, got ${r.status} (${r.json?.message})`);
  return `200 added variant=${vipEarlyVariantId}`;
});

await runTest("TC-014", "VIP Early Access: ibu_sari (MEMBER) ditolak 403 VIP_ACCESS_REQUIRED", async () => {
  const r = await api("POST", "/cart/items", {
    token: sari.token,
    body: { variant_id: vipEarlyVariantId, qty: 1 },
  });
  assert(r.status === 403, `Expected 403, got ${r.status} (${r.json?.message})`);
  const code = r.json?.errors?.[0]?.code || "";
  assert(code === "VIP_ACCESS_REQUIRED", `Expected code VIP_ACCESS_REQUIRED, got ${code}`);
  return `403 ${code}`;
});

await runTest("TC-015", "COMING_SOON ditolak untuk MEMBER_VIP (403 PRODUCT_NOT_RELEASED)", async () => {
  const r = await api("POST", "/cart/items", {
    token: rina.token,
    body: { variant_id: comingSoonVariantId, qty: 1 },
  });
  assert(r.status === 403, `Expected 403, got ${r.status} (${r.json?.message})`);
  return `403 ${r.json?.errors?.[0]?.code || ""}`;
});

await runTest("TC-016", "Stok 0 ditolak add-to-cart (409 OUT_OF_STOCK)", async () => {
  const r = await api("POST", "/cart/items", {
    token: rina.token,
    body: { variant_id: outOfStockVariantId, qty: 1 },
  });
  assert(r.status === 409, `Expected 409, got ${r.status} (${r.json?.message})`);
  return `409 ${r.json?.errors?.[0]?.code || ""}`;
});

// --- CART, SHIPPING CACHE & VOUCHER (TC-017..TC-023) ---
await runTest("TC-017", "Cart add/get/update qty (produk OPEN)", async () => {
  const add = await api("POST", "/cart/items", {
    token: sari.token,
    body: { variant_id: openVariantId, qty: 1 },
  });
  assert(add.status === 200, `Add expected 200, got ${add.status} (${add.json?.message})`);
  const upd = await api("PATCH", `/cart/items/${openVariantId}`, {
    token: sari.token,
    body: { qty: 2 },
  });
  assert(upd.status === 200, `Update expected 200, got ${upd.status} (${upd.json?.message})`);
  const get = await api("GET", "/cart", { token: sari.token });
  assert(get.status === 200, `GET /cart expected 200, got ${get.status}`);
  const item = (get.json.data.items || []).find((i) => i.variant_id === openVariantId);
  assert(item && item.qty === 2, `Expected qty=2, got ${item?.qty}`);
  return `qty=${item.qty}, subtotal=${get.json.data.subtotal}`;
});

await runTest("TC-018", "Cart update melebihi stok (ditolak 409 / di-clamp)", async () => {
  const overQty = Math.min(99, openProductInitialStock + 5);
  const r = await api("PATCH", `/cart/items/${openVariantId}`, {
    token: sari.token,
    body: { qty: overQty },
  });
  assert(r.status === 409 || (r.status === 200 && (r.json?.data?.items || []).find((i) => i.variant_id === openVariantId)?.qty <= openProductInitialStock), `Unexpected status=${r.status} (${r.json?.message})`);
  return `reqQty=${overQty}, stock=${openProductInitialStock}, status=${r.status} (${r.json?.errors?.[0]?.code || r.json?.message})`;
});

await runTest("TC-019", "Cart merge & clamp stok (dengan warnings)", async () => {
  const r = await api("POST", "/cart/merge", {
    token: sari.token,
    body: { items: [{ variant_id: openVariantAltId, qty: 999 }] },
  });
  assert(r.status === 200, `Merge expected 200, got ${r.status} (${r.json?.message})`);
  const mergedItem = (r.json.data.items || []).find((i) => i.variant_id === openVariantAltId);
  assert(mergedItem && mergedItem.qty <= 50, `Expected clamped qty, got ${mergedItem?.qty}`);
  const warnings = r.json.data.warnings || [];
  const clamped = r.json.data.clamped_messages || [];
  assert(warnings.length > 0 && clamped.length > 0, `Expected non-empty warnings & clamped_messages, got warnings=${JSON.stringify(warnings)}`);
  return `mergedQty=${mergedItem.qty}, warnings=${warnings.length} ("${warnings[0]}")`;
});

// Ensure Rina has enough cart subtotal for voucher VIP25 (min 180k) & KOFU10 (min 200k)
await api("POST", "/cart/items", {
  token: rina.token,
  body: { variant_id: openVariantId, qty: 2 },
});

const rinaAddrs = await api("GET", "/me/addresses", { token: rina.token });
rinaAddressId = rinaAddrs.json?.data?.[0]?.id || "";

await runTest("TC-020", "Shipping destinations & rates cache 2x konsisten", async () => {
  const dest = await api("GET", "/shipping/destinations?q=kebayoran");
  assert(dest.status === 200 && (dest.json?.data || []).length > 0, `Destinations expected >0, got ${dest.status}`);
  const r1 = await api("POST", "/shipping/rates", { token: rina.token, body: { address_id: rinaAddressId } });
  const r2 = await api("POST", "/shipping/rates", { token: rina.token, body: { address_id: rinaAddressId } });
  assert(r1.status === 200 && r2.status === 200, `Rates expected 200/200, got ${r1.status}/${r2.status}`);
  const rates1 = r1.json?.data?.rates || r1.json?.data || [];
  const rates2 = r2.json?.data?.rates || r2.json?.data || [];
  assert(JSON.stringify(rates1) === JSON.stringify(rates2), "Respons ongkir ke-1 dan ke-2 tidak konsisten");
  assert(typeof r1.json?.data?.cached === "boolean" && r2.json?.data?.cached === true, `Expected cached boolean (2nd=true), got ${r1.json?.data?.cached}/${r2.json?.data?.cached}`);
  return `rates=${rates1.length}, cached1=${r1.json?.data?.cached}, cached2=${r2.json?.data?.cached}, ms=${r1.ms}/${r2.ms}`;
});

await runTest("TC-021", "Voucher KOFU10 valid untuk ibu_sari", async () => {
  const r = await api("POST", "/vouchers/validate", {
    token: sari.token,
    body: { code: "KOFU10" },
  });
  assert(r.status === 200, `Expected 200, got ${r.status} (${r.json?.message})`);
  assert(r.json.data.discount_amount > 0, `Expected discount > 0, got ${r.json.data.discount_amount}`);
  return `discount=${r.json.data.discount_amount}, subtotal=${r.json.data.subtotal}`;
});

await runTest("TC-022", "Voucher VIP25 ditolak 403 untuk ibu_sari, valid 200 untuk bunda_rina", async () => {
  const mem = await api("POST", "/vouchers/validate", {
    token: sari.token,
    body: { code: "VIP25" },
  });
  const vip = await api("POST", "/vouchers/validate", {
    token: rina.token,
    body: { code: "VIP25" },
  });
  assert(mem.status === 403, `MEMBER expected 403, got ${mem.status} (${mem.json?.message})`);
  assert(vip.status === 200 && vip.json.data.discount_amount === 25000, `VIP expected 200 & discount 25000, got ${vip.status} (${vip.json?.data?.discount_amount})`);
  return `ibu_sari=403 ${mem.json?.errors?.[0]?.code || ""}, bunda_rina=200 disc=25000`;
});

await runTest("TC-023", "Voucher kosong (422), ngawur (404 openapi) & DESEMBER5 expired (409)", async () => {
  const empty = await api("POST", "/vouchers/validate", {
    token: rina.token,
    body: { code: "" },
  });
  const fake = await api("POST", "/vouchers/validate", {
    token: rina.token,
    body: { code: "VOUCHER_NGAWUR_999" },
  });
  const exp = await api("POST", "/vouchers/validate", {
    token: rina.token,
    body: { code: "DESEMBER5" },
  });
  assert(empty.status === 422, `Voucher kosong expected 422, got ${empty.status}`);
  assert(fake.status === 404 && fake.json?.errors?.[0]?.code === "VOUCHER_NOT_FOUND", `Kode ngawur expected 404 VOUCHER_NOT_FOUND, got ${fake.status} (${fake.json?.errors?.[0]?.code})`);
  assert(exp.status === 409, `DESEMBER5 expired expected 409, got ${exp.status}`);
  return `empty=${empty.status}, fake=${fake.status}(VOUCHER_NOT_FOUND), expired=${exp.status}(${exp.json?.errors?.[0]?.code || ""})`;
});

// --- CHECKOUT, ORDER LIFECYCLE & AUTO-UPGRADE VIP (TC-024..TC-030) ---
await runTest("TC-024", "Atomic Checkout + Idempotency-Key replay tanpa order ganda", async () => {
  const idemKey = crypto.randomUUID();
  const payload = {
    address_id: rinaAddressId,
    courier_code: "jne",
    courier_service: "REG",
    voucher_code: "VIP25",
    payment_method: "qris",
    notes: "QA E2E order",
  };
  const r1 = await api("POST", "/orders", {
    token: rina.token,
    headers: { "Idempotency-Key": idemKey },
    body: payload,
  });
  const r2 = await api("POST", "/orders", {
    token: rina.token,
    headers: { "Idempotency-Key": idemKey },
    body: payload,
  });
  assert([200, 201].includes(r1.status), `Order 1 expected 200/201, got ${r1.status} (${r1.json?.message})`);
  assert([200, 201].includes(r2.status), `Order 2 replay expected 200/201, got ${r2.status} (${r2.json?.message})`);
  const o1 = r1.json.data;
  const o2 = r2.json.data;
  assert(o1.id === o2.id && o1.order_number === o2.order_number, `Idempotency gagal! o1=${o1.id}, o2=${o2.id}`);
  createdOrderId = o1.id;
  createdOrderNumber = o1.order_number;
  return `status=${r1.status}/${r2.status}, order=${o1.order_number}, grand_total=${o1.grand_total}`;
});

await runTest("TC-025", "Self-cancel order PENDING_PAYMENT mengembalikan stok varian", async () => {
  const before = await api("GET", "/products/legging-flare-rib-oat");
  const stockBefore = before.json.data.variants.find((v) => v.id === openVariantId).stock_qty;
  const cancel = await api("POST", `/orders/${createdOrderId}/cancel`, {
    token: rina.token,
    body: { reason: "Uji QA self-cancel" },
  });
  assert(cancel.status === 200 && cancel.json.data.status === "CANCELLED", `Cancel expected 200 CANCELLED, got ${cancel.status} (${cancel.json?.message})`);
  const after = await api("GET", "/products/legging-flare-rib-oat");
  const stockAfter = after.json.data.variants.find((v) => v.id === openVariantId).stock_qty;
  assert(stockAfter === stockBefore + 2, `Stok tidak kembali sesuai qty=2! before=${stockBefore}, after=${stockAfter}`);
  return `CANCELLED, stock ${stockBefore}->${stockAfter}`;
});

// Lookup seeded orders
const rinaOrders = await api("GET", "/orders?limit=20", { token: rina.token });
const rinaOrdList = rinaOrders.json?.data?.items || [];
const rinaShipped = rinaOrdList.find((o) => o.order_number === "#KFU-2026-0046");
const rinaPending = rinaOrdList.find((o) => o.order_number === "#KFU-2026-0052");
rinaShippedOrderId = rinaShipped?.id || "";
rinaShippedOrderVersion = rinaShipped?.version || 1;
rinaPendingOrderId = rinaPending?.id || "";

const sariOrders = await api("GET", "/orders?limit=20", { token: sari.token });
const sariShipped = (sariOrders.json?.data?.items || []).find((o) => o.order_number === "#KFU-2026-0048");
sariShippedOrderId = sariShipped?.id || "";

await runTest("TC-026", "Tolak self-cancel pada order non-PENDING_PAYMENT (409)", async () => {
  const r = await api("POST", `/orders/${rinaShippedOrderId}/cancel`, {
    token: rina.token,
    body: { reason: "Coba batal order shipped" },
  });
  assert(r.status === 409, `Expected 409, got ${r.status} (${r.json?.message})`);
  return `409 ${r.json?.errors?.[0]?.code || ""}`;
});

await runTest("TC-027", "Reorder dari order batal menyalin item ke keranjang", async () => {
  const r = await api("POST", `/orders/${createdOrderId}/reorder`, { token: rina.token });
  assert(r.status === 200, `Reorder expected 200, got ${r.status} (${r.json?.message})`);
  const cart = await api("GET", "/cart", { token: rina.token });
  assert((cart.json?.data?.items || []).length > 0, "Keranjang masih kosong setelah reorder");
  return `itemsInCart=${cart.json.data.items.length}`;
});

await runTest("TC-028", "sync-payment cooldown 15 detik (429)", async () => {
  const r1 = await api("POST", `/orders/${rinaPendingOrderId}/sync-payment`, { token: rina.token, body: {} });
  const r2 = await api("POST", `/orders/${rinaPendingOrderId}/sync-payment`, { token: rina.token, body: {} });
  assert(r1.status === 200, `sync-payment 1 expected 200, got ${r1.status} (${r1.json?.message})`);
  assert(r2.status === 429, `sync-payment 2 expected 429, got ${r2.status} (${r2.json?.message})`);
  return `call1=200, call2=429 ${r2.json?.errors?.[0]?.code || ""}`;
});

await runTest("TC-029", "Complete #KFU-2026-0048 -> EXP tanpa ongkir + Auto-Upgrade VIP + Notif", async () => {
  const comp = await api("POST", `/orders/${sariShippedOrderId}/complete`, { token: sari.token });
  assert(comp.status === 200, `Complete expected 200, got ${comp.status} (${comp.json?.message})`);
  const me = await api("GET", "/me", { token: sari.token });
  assert(me.json.data.lifetime_spend === 2572000, `Expected spend 2572000 (1450000+1122000 tanpa ongkir 18000), got ${me.json.data.lifetime_spend}`);
  assert(me.json.data.role === "MEMBER_VIP", `Expected role MEMBER_VIP, got ${me.json.data.role}`);
  const notifs = await api("GET", "/notifications", { token: sari.token });
  const vipNotif = (notifs.json?.data?.items || notifs.json?.data || []).find((n) => /VIP/i.test(n.title || "") || /VIP/i.test(n.type || ""));
  assert(Boolean(vipNotif), "Notifikasi auto-upgrade VIP tidak ditemukan");
  return `spend=${me.json.data.lifetime_spend}, role=${me.json.data.role}, notif=${vipNotif.title}`;
});

await runTest("TC-030", "GET /faqs & GET/PATCH /notifications read", async () => {
  const faqs = await api("GET", "/faqs");
  const faqList = Array.isArray(faqs.json?.data) ? faqs.json.data : faqs.json?.data?.items || faqs.json?.data?.faqs || [];
  assert(faqs.status === 200 && faqList.length >= 4, `FAQs expected >=4, got status=${faqs.status} keys=${Object.keys(faqs.json?.data || {}).join(",")}`);
  const notifs = await api("GET", "/notifications", { token: sari.token });
  assert(notifs.status === 200, `Notifications expected 200, got ${notifs.status}`);
  const items = notifs.json?.data?.items || notifs.json?.data || [];
  assert(items.length > 0, "Tidak ada notifikasi");
  const mark = await api("PATCH", `/notifications/${items[0].id}/read`, { token: sari.token });
  assert(mark.status === 200, `Mark read expected 200, got ${mark.status}`);
  return `faqs=${faqList.length}, faqShape=${Array.isArray(faqs.json?.data) ? "array" : Object.keys(faqs.json?.data || {}).join("/")}, notifs=${items.length}, markedRead=200`;
});

// --- WEB ADMIN & RBAC 2 ARAH (TC-031..TC-039) ---
await runTest("TC-031", "RBAC: GUEST -> /admin/dashboard (401), MEMBER_VIP -> (403)", async () => {
  const g = await api("GET", "/admin/dashboard");
  const m = await api("GET", "/admin/dashboard", { token: rina.token });
  assert(g.status === 401, `GUEST expected 401, got ${g.status}`);
  assert(m.status === 403, `MEMBER_VIP expected 403, got ${m.status}`);
  return `GUEST=401, MEMBER_VIP=403`;
});

await runTest("TC-032", "RBAC 2 Arah: ADMIN dilarang transaksi pelanggan (403)", async () => {
  const a1 = await api("GET", "/me/addresses", { token: admin.token });
  const a2 = await api("POST", "/cart/items", { token: admin.token, body: { variant_id: openVariantId, qty: 1 } });
  const a3 = await api("GET", "/orders", { token: admin.token });
  assert(a1.status === 403 && a2.status === 403 && a3.status === 403, `Expected 403/403/403, got ${a1.status}/${a2.status}/${a3.status}`);
  return `addresses=403, cart=403, orders=403`;
});

await runTest("TC-033", "Admin Dashboard KPI", async () => {
  const r = await api("GET", "/admin/dashboard", { token: admin.token });
  assert(r.status === 200, `Expected 200, got ${r.status}`);
  assert(typeof r.json.data.total_vip_members === "number", "Missing total_vip_members");
  return `vip=${r.json.data.total_vip_members}, toProcess=${r.json.data.orders_to_process}, lowStock=${r.json.data.low_stock_sku_count}`;
});

await runTest("TC-034", "Admin CRUD Produk & Validasi harga VIP / Upload invalid", async () => {
  const cms = await api("GET", "/admin/cms", { token: admin.token });
  const catId = cms.json?.data?.categories?.[0]?.id;
  // (a) price_vip > price_regular -> 422
  const badPrice = await api("POST", "/admin/products", {
    token: admin.token,
    body: {
      category_id: catId,
      name: "Produk Salah Harga",
      slug: `produk-salah-${ts}`,
      description: "Test",
      tag: "NEW_DROP",
      images: ["/images/prod-01-ruffle.png"],
      variants: [
        {
          sku: `BAD-${ts}`,
          color_name: "Dusty",
          color_hex: "#D595A2",
          size_label: "4T",
          weight_grams: 150,
          price_regular: 100000,
          price_vip: 120000,
          stock_qty: 5,
        },
      ],
    },
  });
  assert(badPrice.status === 422, `price_vip > price_regular expected 422, got ${badPrice.status}`);

  // (b) upload invalid file -> 422
  const fd = new FormData();
  fd.append("file", new Blob(["not an image script"], { type: "text/plain" }), "evil.txt");
  const badUpload = await api("POST", "/admin/uploads/image", { token: admin.token, rawBody: fd });
  assert(badUpload.status === 422, `Invalid upload expected 422, got ${badUpload.status}`);

  // (c) valid product create + archive
  const good = await api("POST", "/admin/products", {
    token: admin.token,
    body: {
      category_id: catId,
      name: `Produk QA ${ts}`,
      slug: `produk-qa-${ts}`,
      description: "Produk uji QA",
      tag: "BESTSELLER",
      images: [
        { image_url: "/images/prod-01-ruffle.png", alt_text: "Depan", sort_order: 0 },
        { image_url: "/images/prod-03-tunic.png", alt_text: "Detail", sort_order: 1 },
      ],
      variants: [
        {
          sku: `QA-${ts}-4T`,
          color_name: "Oat",
          color_hex: "#EAE0D5",
          size_label: "4T",
          weight_grams: 180,
          price_regular: 120000,
          price_vip: 99000,
          stock_qty: 5,
        },
      ],
    },
  });
  assert(good.status === 201, `Create product expected 201, got ${good.status} (${good.json?.message})`);
  createdProductId = good.json.data.id;
  const arch = await api("DELETE", `/admin/products/${createdProductId}`, { token: admin.token });
  assert(arch.status === 200, `Archive expected 200, got ${arch.status}`);
  return `badPrice=422, badUpload=422, created=201, archived=200`;
});

await runTest("TC-035", "Admin Order Hold (tanpa alasan 422, dengan alasan 200) & Optimistic Lock 409", async () => {
  const noReason = await api("PATCH", `/admin/orders/${rinaShippedOrderId}/hold`, {
    token: admin.token,
    body: { version: rinaShippedOrderVersion, is_auto_complete_held: true, reason: "" },
  });
  assert(noReason.status === 422, `Hold without reason expected 422, got ${noReason.status}`);
  const okHold = await api("PATCH", `/admin/orders/${rinaShippedOrderId}/hold`, {
    token: admin.token,
    body: { version: rinaShippedOrderVersion, is_auto_complete_held: true, reason: "Menunggu konfirmasi ekspedisi QA" },
  });
  assert(okHold.status === 200 && okHold.json.data.is_auto_complete_held === true, `Hold expected 200, got ${okHold.status}`);
  const stale = await api("PATCH", `/admin/orders/${rinaShippedOrderId}/hold`, {
    token: admin.token,
    body: { version: rinaShippedOrderVersion, is_auto_complete_held: false, reason: "Release stale" },
  });
  assert(stale.status === 409, `Stale version expected 409, got ${stale.status}`);
  // Release hold cleanly
  await api("PATCH", `/admin/orders/${rinaShippedOrderId}/hold`, {
    token: admin.token,
    body: { version: okHold.json.data.version, is_auto_complete_held: false, reason: "Selesai uji QA" },
  });
  return `noReason=422, hold=200, staleVersion=409`;
});

await runTest("TC-036", "Admin Voucher duplikat UPPER(code) ditolak 409", async () => {
  const r = await api("POST", "/admin/vouchers", {
    token: admin.token,
    body: {
      code: "kofu10",
      title: "Dup Test",
      description: "Test duplikat",
      discount_type: "FIXED",
      discount_value: 10000,
      min_order_amount: 50000,
      target_role: "ALL_MEMBERS",
      starts_at: new Date(Date.now() - 3600000).toISOString(),
      ends_at: new Date(Date.now() + 86400000).toISOString(),
    },
  });
  assert(r.status === 409, `Duplicate voucher expected 409, got ${r.status} (${r.json?.message})`);
  return `409 ${r.json?.errors?.[0]?.code || ""}`;
});

await runTest("TC-037", "Admin Customers search WA 081234567890 & Export WA Opt-In CSV", async () => {
  const srch = await api("GET", "/admin/customers?q=081234567890", { token: admin.token });
  assert(srch.status === 200, `Search expected 200, got ${srch.status}`);
  const found = (srch.json?.data?.items || []).find((c) => c.username === "bunda_rina");
  assert(Boolean(found), "bunda_rina tidak ditemukan lewat pencarian WA 081234567890");
  const csv = await api("GET", "/admin/customers/export-wa", { token: admin.token });
  assert(csv.status === 200, `Export CSV expected 200, got ${csv.status}`);
  assert((csv.ct || "").includes("text/csv"), `Expected text/csv, got ${csv.ct}`);
  assert(csv.text.includes("6281234567890"), "CSV tidak memuat bunda_rina opt-in");
  return `found=${found.wa_number}, csvBytes=${csv.text.length}`;
});

await runTest("TC-038", "Admin CMS 4 tab & Kategori auto-slug unik", async () => {
  const cms = await api("GET", "/admin/cms", { token: admin.token });
  assert(cms.status === 200, `GET /admin/cms expected 200, got ${cms.status}`);
  const d = cms.json.data;
  assert(Array.isArray(d.banners) && Array.isArray(d.categories) && Array.isArray(d.size_guides) && Array.isArray(d.faqs), `CMS 4 tab keys missing: ${Object.keys(d).join(",")}`);
  const cat = await api("POST", "/admin/cms/categories", {
    token: admin.token,
    body: { name: `Setelan Santai QA ${ts}`, sort_order: 99, is_active: true },
  });
  assert(cat.status === 201 && Boolean(cat.json?.data?.slug), `Create category expected 201 + auto-slug, got ${cat.status}`);
  const del = await api("DELETE", `/admin/cms/categories/${cat.json.data.id}`, { token: admin.token });
  assert(del.status === 200, `Delete temp category expected 200, got ${del.status}`);
  return `banners=${d.banners.length}, cats=${d.categories.length}, sg=${d.size_guides.length}, faqs=${d.faqs.length}, autoSlug=${cat.json.data.slug}`;
});

await runTest("TC-039", "Admin Settings grandfathered VIP & Audit Log tercatat", async () => {
  const upd = await api("PATCH", "/admin/settings", {
    token: admin.token,
    body: { vip_threshold_amount: 5000000 },
  });
  assert(upd.status === 200, `Update settings expected 200, got ${upd.status}`);
  const rinaMe = await api("GET", "/me", { token: rina.token });
  assert(rinaMe.json.data.role === "MEMBER_VIP", `bunda_rina seharusnya tetap MEMBER_VIP (grandfathered), got ${rinaMe.json.data.role}`);
  // restore
  await api("PATCH", "/admin/settings", {
    token: admin.token,
    body: { vip_threshold_amount: 2500000 },
  });
  const logs = await api("GET", "/admin/audit-logs?limit=50", { token: admin.token });
  assert(logs.status === 200, `Audit logs expected 200, got ${logs.status}`);
  const actions = new Set((logs.json?.data?.items || []).map((l) => l.action));
  assert(actions.has("UPDATE_SETTINGS") && actions.has("HOLD_ORDER") && actions.has("CREATE_PRODUCT"), `Audit log kurang lengkap: ${[...actions].join(",")}`);
  return `grandfathered=MEMBER_VIP, auditActions=${actions.size}`;
});

await runTest("TC-040", "6 Kondisi Error (401/403/404/409/422/429) uniform JSON + X-Request-ID", async () => {
  const required = [401, 403, 404, 409, 422, 429];
  const missing = required.filter((c) => !observedErrors.has(c));
  const badEnvelopes = [];
  const stackLeaks = [];
  const server5xx = [];
  for (const [code, list] of observedErrors.entries()) {
    if (code >= 500) server5xx.push(...list);
    for (const item of list) {
      if (!item.isUniform) badEnvelopes.push(item);
      if (item.hasStackLeak) stackLeaks.push(item);
    }
  }
  assert(missing.length === 0, `Status belum terobservasi: ${missing.join(",")}`);
  assert(server5xx.length === 0, `Terjadi error 5xx: ${JSON.stringify(server5xx)}`);
  assert(badEnvelopes.length === 0, `Envelope tidak uniform: ${JSON.stringify(badEnvelopes)}`);
  assert(stackLeaks.length === 0, `Stack leak terdeteksi: ${JSON.stringify(stackLeaks)}`);
  return `verified=${required.map((c) => `${c}(${observedErrors.get(c).length})`).join(", ")}`;
});

// Summary
const passCount = results.filter((r) => r.status === "PASS").length;
const failCount = results.filter((r) => r.status === "FAIL").length;
console.log("\n=== RINGKASAN Q1A FUNCTIONAL E2E ===");
console.log(`TOTAL=${results.length} | PASS=${passCount} | FAIL=${failCount}`);

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const saveTarget = path.join(scriptDir, "q1_e2e_results.json");
fs.writeFileSync(
  saveTarget,
  JSON.stringify({ timestamp: new Date().toISOString(), total: results.length, pass: passCount, fail: failCount, results, observedErrors: Object.fromEntries(observedErrors) }, null, 2),
);
console.log(`Saved report: ${saveTarget}`);
process.exitCode = failCount > 0 ? 1 : 0;
