/**
 * Q1B iOS Safari & Responsive Browser Audit — Kofu (PRJ-02)
 * Zero-dependency CDP runner menggunakan Chrome/Chromium lokal (tidak menyentuh 03-app/frontend/package.json).
 *
 * Viewports: 375x812, 390x844, 768x1024, 1440x900
 * Kriteria:
 *  1. Horizontal overflow (scrollWidth <= innerWidth)
 *  2. Visible text font-size >= 12px (termasuk /admin/*)
 *  3. Mobile input/select/textarea font-size >= 16px (375 & 390)
 *  4. Mobile touch target >= 44x44px (375 & 390)
 *  5. Broken images, console error, pageerror, CSP violation, React hydration warning
 *  6. PWA manifest.webmanifest, apple-touch-icon (200 OK), viewport-fit=cover
 *  + Strict Non-Goals DOM check pada halaman publik
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const WEB_BASE = process.env.WEB_BASE || "http://localhost:3000";
const API_BASE = process.env.API_BASE || "http://localhost:8080/api/v1";
const DEBUG_PORT = 9333;

const CHROME_CANDIDATES = [
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
];
const CHROME_PATH = CHROME_CANDIDATES.find((p) => fs.existsSync(p));
if (!CHROME_PATH) {
  console.error("Chrome/Edge lokal tidak ditemukan.");
  process.exit(1);
}

const VIEWPORTS = [
  { name: "375x812", width: 375, height: 812, mobile: true, dpr: 2 },
  { name: "390x844", width: 390, height: 844, mobile: true, dpr: 3 },
  { name: "768x1024", width: 768, height: 1024, mobile: false, dpr: 2 },
  { name: "1440x900", width: 1440, height: 900, mobile: false, dpr: 1 },
];

const GUEST_ROUTES = ["/auth/login", "/auth/register"];
const PUBLIC_NONGOAL_ROUTES = ["/", "/catalog", "/products/legging-flare-rib-oat", "/faq"];
const MEMBER_ROUTES = [
  "/",
  "/catalog",
  "/products/legging-flare-rib-oat",
  "/cart",
  "/checkout",
  "/orders",
  "/account",
  "/faq",
  "/notifications",
];
const ADMIN_ROUTES = [
  "/admin",
  "/admin/products",
  "/admin/products/editor",
  "/admin/orders",
  "/admin/vouchers",
  "/admin/customers",
  "/admin/cms",
  "/admin/settings",
  "/admin/audit-logs",
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class CDPClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.ws = null;
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
  }
  async connect() {
    await new Promise((resolve, reject) => {
      const ws = new WebSocket(this.wsUrl);
      this.ws = ws;
      ws.addEventListener("open", () => resolve());
      ws.addEventListener("error", (err) => reject(err));
      ws.addEventListener("message", (ev) => {
        const msg = JSON.parse(String(ev.data));
        if (msg.id && this.pending.has(msg.id)) {
          const { resolve: res, reject: rej } = this.pending.get(msg.id);
          this.pending.delete(msg.id);
          if (msg.error) rej(new Error(msg.error.message));
          else res(msg.result);
        } else if (msg.method) {
          const cbs = this.listeners.get(msg.method) || [];
          for (const cb of cbs) cb(msg.params);
        }
      });
    });
  }
  on(method, cb) {
    const arr = this.listeners.get(method) || [];
    arr.push(cb);
    this.listeners.set(method, arr);
  }
  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expression) {
    const res = await this.send("Runtime.evaluate", {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (res.exceptionDetails) {
      throw new Error(res.exceptionDetails.text || "JS eval exception");
    }
    return res.result?.value;
  }
  close() {
    try {
      this.ws?.close();
    } catch {}
  }
}

async function waitForCDP(port, tries = 40) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (r.ok) return await r.json();
    } catch {}
    await sleep(250);
  }
  throw new Error("CDP endpoint gagal siap.");
}

async function createTab(port) {
  const r = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" });
  if (!r.ok) throw new Error(`Gagal membuka tab CDP: ${r.status}`);
  return await r.json();
}

async function closeTab(port, id) {
  await fetch(`http://127.0.0.1:${port}/json/close/${id}`).catch(() => {});
}

// Wait for Next.js hydration & network idle heuristic
async function navigateAndWait(cdp, url, state, timeoutMs = 15000) {
  state.docStatus = null;
  state.consoleErrors = [];
  state.pageErrors = [];
  state.cspViolations = [];
  state.hydrationIssues = [];
  state.failedAssets = [];
  state.navUrl = url;

  let loadResolved = false;
  const loadPromise = new Promise((resolve) => {
    const check = () => {
      if (!loadResolved) {
        loadResolved = true;
        resolve();
      }
    };
    state._onLoad = check;
    setTimeout(check, timeoutMs);
  });

  await cdp.send("Page.navigate", { url });
  await loadPromise;
  // Extra wait for client fetches, Suspense & step-scroll to trigger lazy-loaded images
  await sleep(1200);
  await cdp.eval(`(async () => {
    const step = Math.max(400, window.innerHeight * 0.8);
    const maxY = document.documentElement.scrollHeight;
    for (let y = 0; y <= maxY; y += step) {
      window.scrollTo(0, y);
      await new Promise(r => setTimeout(r, 180));
    }
    window.scrollTo(0, 0);
    await new Promise(r => setTimeout(r, 400));
    const imgs = [...document.querySelectorAll('img')].filter(img => {
      const s = getComputedStyle(img);
      return s.display !== 'none' && s.visibility !== 'hidden';
    });
    await Promise.all(imgs.map(img => img.complete ? Promise.resolve() : new Promise(res => {
      const t = setTimeout(res, 2500);
      img.addEventListener('load', () => { clearTimeout(t); res(); }, { once: true });
      img.addEventListener('error', () => { clearTimeout(t); res(); }, { once: true });
    })));
    if (document.fonts && document.fonts.ready) { try { await document.fonts.ready; } catch {} }
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  })()`);
  await sleep(300);
}

const AUDIT_PAGE_JS = (isMobile, checkNonGoals) => `(() => {
  const vw = window.innerWidth;
  const scrollWidth = document.documentElement.scrollWidth;
  const overflowPx = Math.max(0, scrollWidth - vw);

  const isVisible = (el) => {
    if (!el || el.nodeType !== 1) return false;
    const style = getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || parseFloat(style.opacity) === 0) return false;
    if (style.pointerEvents === 'none' && el.tagName !== 'BODY') {
      // still check text? skip hidden overlays
    }
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return false;
    // Skip sr-only
    if (r.width <= 1 && r.height <= 1 && style.overflow === 'hidden') return false;
    if (el.classList && el.classList.contains('sr-only')) return false;
    return true;
  };

  const getSelector = (el) => {
    if (el.id) return '#' + el.id;
    const cls = typeof el.className === 'string'
      ? el.className.trim().split(/\\s+/).slice(0, 3).join('.')
      : '';
    return el.tagName.toLowerCase() + (cls ? '.' + cls : '');
  };

  // 1. Typography floor < 12px on visible text nodes
  const smallFonts = [];
  const seenFontKeys = new Set();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const txt = (node.nodeValue || '').trim();
      if (!txt) return NodeFilter.FILTER_REJECT;
      const p = node.parentElement;
      if (!p) return NodeFilter.FILTER_REJECT;
      const tag = p.tagName;
      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' || tag === 'SVG') return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    }
  });
  let tn;
  while ((tn = walker.nextNode())) {
    const el = tn.parentElement;
    if (!isVisible(el)) continue;
    const style = getComputedStyle(el);
    const fs = parseFloat(style.fontSize);
    if (fs < 11.99) {
      const text = tn.nodeValue.trim().slice(0, 50);
      const sel = getSelector(el);
      const key = sel + '|' + fs.toFixed(1) + '|' + text;
      if (!seenFontKeys.has(key)) {
        seenFontKeys.add(key);
        smallFonts.push({ selector: sel, fontSize: Number(fs.toFixed(2)), text });
      }
    }
  }

  // 2. Mobile input font-size < 16px (anti iOS auto-zoom)
  const smallInputs = [];
  if (${isMobile ? "true" : "false"}) {
    for (const el of document.querySelectorAll('input, select, textarea')) {
      const type = (el.getAttribute('type') || '').toLowerCase();
      if (['hidden', 'checkbox', 'radio', 'file', 'range', 'color'].includes(type)) continue;
      if (!isVisible(el)) continue;
      const fs = parseFloat(getComputedStyle(el).fontSize);
      if (fs < 15.99) {
        smallInputs.push({
          selector: getSelector(el),
          type: type || el.tagName.toLowerCase(),
          placeholder: el.getAttribute('placeholder') || el.getAttribute('name') || '',
          fontSize: Number(fs.toFixed(2)),
        });
      }
    }
  }

  // 3. Mobile touch targets < 44x44px
  const smallTargets = [];
  if (${isMobile ? "true" : "false"}) {
    const seen = new Set();
    const els = document.querySelectorAll('button, a, [role="button"], input[type="checkbox"], input[type="radio"]');
    for (const el of els) {
      if (!isVisible(el)) continue;
      // Ignore inline text links inside paragraphs? Report everything honestly with context!
      const style = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      // If it's a hidden checkbox/radio inside a >=44x44 label wrapper, measure wrapper
      let targetW = r.width;
      let targetH = r.height;
      let labelNote = '';
      if (el.tagName === 'INPUT' && (el.type === 'checkbox' || el.type === 'radio')) {
        const lbl = el.closest('label');
        if (lbl && isVisible(lbl)) {
          const lr = lbl.getBoundingClientRect();
          targetW = Math.max(targetW, lr.width);
          targetH = Math.max(targetH, lr.height);
          labelNote = ' (label wrapper)';
        }
      }
      if (targetW < 43.5 || targetH < 43.5) {
        const text = (el.innerText || el.getAttribute('aria-label') || el.getAttribute('title') || el.getAttribute('href') || '').trim().replace(/\\s+/g, ' ').slice(0, 40);
        const sel = getSelector(el);
        const wRound = Math.round(targetW);
        const hRound = Math.round(targetH);
        const key = sel + '|' + text + '|' + wRound + 'x' + hRound;
        if (!seen.has(key)) {
          seen.add(key);
          smallTargets.push({
            selector: sel + labelNote,
            text,
            width: wRound,
            height: hRound,
            inline: style.display === 'inline',
          });
        }
      }
    }
  }

  // 4. Broken images (visible rendered images only; skip responsive display:none)
  const brokenImages = [];
  const renderedImgs = [...document.querySelectorAll('img')].filter((img) => {
    const st = getComputedStyle(img);
    return st.display !== 'none' && st.visibility !== 'hidden';
  });
  const totalImages = renderedImgs.length;
  for (const img of renderedImgs) {
    const src = img.currentSrc || img.getAttribute('src') || '';
    if (!img.complete || img.naturalWidth === 0) {
      brokenImages.push({ src, alt: img.getAttribute('alt') || '' });
    }
  }

  // 5. Meta checks
  const viewportMeta = document.querySelector('meta[name="viewport"]')?.getAttribute('content') || '';
  const appleIconHref = document.querySelector('link[rel="apple-touch-icon"]')?.getAttribute('href') || '';
  const manifestHref = document.querySelector('link[rel="manifest"]')?.getAttribute('href') || '';

  // 6. Strict Non-Goals text check
  const nonGoalHits = [];
  if (${checkNonGoals ? "true" : "false"}) {
    const bodyText = (document.body.innerText || '').toLowerCase();
    const checks = [
      { label: 'wishlist/favorit', re: /\\b(wishlist|daftar favorit|tambahkan ke favorit)\\b/i },
      { label: 'rating bintang', re: /\\b(rating produk|ulasan pembeli|bintang \\d)\\b/i },
      { label: 'dropship', re: /\\bdropship(per)?\\b/i },
      { label: 'live chat in-app', re: /\\blive chat\\b/i },
      { label: 'google oauth', re: /\\b(masuk dengan google|login.*google|daftar dengan google|continue with google)\\b/i },
    ];
    for (const c of checks) {
      if (c.re.test(bodyText)) {
        const m = bodyText.match(c.re);
        nonGoalHits.push({ rule: c.label, match: m ? m[0] : '' });
      }
    }
  }

  const bodyTextLen = (document.body.innerText || '').trim().length;
  const h1Text = (document.querySelector('h1')?.innerText || '').trim().slice(0, 60);
  const is404 = /404|halaman tidak ditemukan|not found/i.test(document.title + ' ' + h1Text) && bodyTextLen < 800;

  return {
    pathname: location.pathname,
    finalUrl: location.href,
    title: document.title,
    h1Text,
    is404,
    vw,
    scrollWidth,
    overflowPx,
    smallFonts,
    smallInputs,
    smallTargets,
    totalImages,
    brokenImages,
    viewportMeta,
    appleIconHref,
    manifestHref,
    nonGoalHits,
  };
})()`;

async function uiLogin(cdp, identifier, password, state) {
  await navigateAndWait(cdp, `${WEB_BASE}/auth/login`, state);
  const res = await cdp.eval(`(async () => {
    const setInput = (el, val) => {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(el, val);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    };
    const inputs = [...document.querySelectorAll('form input')];
    const idInput = inputs.find(i => i.type === 'text' || i.type === 'tel' || /username|wa|identifier/i.test(i.name + i.placeholder));
    const pwInput = inputs.find(i => i.type === 'password');
    if (!idInput || !pwInput) return { ok: false, reason: 'input not found: ' + inputs.length };
    setInput(idInput, ${JSON.stringify(identifier)});
    setInput(pwInput, ${JSON.stringify(password)});
    const btn = document.querySelector('form button[type="submit"]') || document.querySelector('form button');
    if (!btn) return { ok: false, reason: 'submit button not found' };
    btn.click();
    return { ok: true };
  })()`);
  if (!res?.ok) throw new Error(`UI login gagal untuk ${identifier}: ${res?.reason}`);
  // Wait for redirect after login
  for (let i = 0; i < 20; i++) {
    await sleep(400);
    const cur = await cdp.eval(`location.pathname`).catch(() => "/auth/login");
    if (cur && !cur.startsWith("/auth/login")) return cur;
  }
  const errMsg = await cdp.eval(`document.body.innerText.slice(0, 300)`).catch(() => "");
  throw new Error(`UI login timeout untuk ${identifier}. Halaman: ${errMsg}`);
}

async function ensureRinaHasCartItem() {
  const loginRes = await fetch(`${API_BASE}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ identifier: "bunda_rina", password: "Kofu1234" }),
  });
  const loginJson = await loginRes.json();
  const token = loginJson?.data?.access_token;
  if (!token) return;
  const prodRes = await fetch(`${API_BASE}/products/legging-flare-rib-oat`);
  const prodJson = await prodRes.json();
  const varId = prodJson?.data?.variants?.find((v) => v.stock_qty >= 2)?.id;
  if (!varId) return;
  await fetch(`${API_BASE}/cart/items`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ variant_id: varId, qty: 2 }),
  });
}

async function main() {
  console.log("=== Kofu (PRJ-02) Q1B iOS Safari & Responsive Browser Audit ===");
  console.log(`Browser: ${CHROME_PATH}`);
  console.log(`Target : ${WEB_BASE}\n`);

  // Check PWA manifest & apple-touch-icon directly via HTTP first
  const pwa = { manifest: null, appleTouchIcon: null, viewportFitCover: false };
  try {
    const mRes = await fetch(`${WEB_BASE}/manifest.webmanifest`);
    const mJson = mRes.ok ? await mRes.json().catch(() => null) : null;
    pwa.manifest = {
      status: mRes.status,
      validJson: Boolean(mJson),
      hasName: Boolean(mJson?.name),
      hasIcons: Array.isArray(mJson?.icons) && mJson.icons.length > 0,
      hasDisplay: Boolean(mJson?.display),
      name: mJson?.name || "",
      display: mJson?.display || "",
      iconsCount: mJson?.icons?.length || 0,
    };
  } catch (err) {
    pwa.manifest = { status: 0, error: String(err) };
  }

  await ensureRinaHasCartItem();

  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "kofu-qa-chrome-"));
  const chrome = spawn(
    CHROME_PATH,
    [
      `--remote-debugging-port=${DEBUG_PORT}`,
      "--headless=new",
      "--disable-gpu",
      "--no-first-run",
      "--no-default-browser-check",
      `--user-data-dir=${userDataDir}`,
      "about:blank",
    ],
    { stdio: "ignore" },
  );

  const report = {
    timestamp: new Date().toISOString(),
    browser: CHROME_PATH,
    pwa,
    entries: [],
    nonGoalFindings: [],
  };

  try {
    await waitForCDP(DEBUG_PORT);
    const tab = await createTab(DEBUG_PORT);
    const cdp = new CDPClient(tab.webSocketDebuggerUrl);
    await cdp.connect();

    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    await cdp.send("Network.enable");
    await cdp.send("Log.enable");

    const state = {
      docStatus: null,
      consoleErrors: [],
      pageErrors: [],
      cspViolations: [],
      hydrationIssues: [],
      failedAssets: [],
      navUrl: "",
      _onLoad: null,
    };

    cdp.on("Page.loadEventFired", () => state._onLoad?.());
    cdp.on("Network.responseReceived", (p) => {
      if (p.type === "Document" && state.navUrl && p.response?.url?.startsWith(WEB_BASE)) {
        state.docStatus = p.response.status;
      }
      if (p.response?.status >= 400 && !p.response.url.includes("favicon.ico")) {
        state.failedAssets.push({ url: p.response.url, status: p.response.status, type: p.type });
      }
    });
    cdp.on("Runtime.consoleAPICalled", (p) => {
      const text = (p.args || []).map((a) => a.value ?? a.description ?? "").join(" ").slice(0, 300);
      if (/hydration|did not match|hydrated/i.test(text)) {
        state.hydrationIssues.push(text);
      }
      if (/content security policy|csp/i.test(text)) {
        state.cspViolations.push(text);
      }
      if (p.type === "error") {
        state.consoleErrors.push(text);
      }
    });
    cdp.on("Runtime.exceptionThrown", (p) => {
      const text = (p.exceptionDetails?.exception?.description || p.exceptionDetails?.text || "").slice(0, 300);
      state.pageErrors.push(text);
    });
    cdp.on("Log.entryAdded", (p) => {
      const e = p.entry || {};
      const text = (e.text || "").slice(0, 300);
      if (e.source === "security" || /content security policy/i.test(text)) {
        state.cspViolations.push(text);
      }
      if (e.level === "error" && !/Failed to load resource: the server responded with a status of 404/i.test(text)) {
        // Keep console hygiene honest: record network/runtime errors separately too
        state.consoleErrors.push(`[${e.source}] ${text}`);
      } else if (e.level === "error") {
        state.consoleErrors.push(`[${e.source}] ${text}`);
      }
    });

    async function auditRoute(role, route, vp) {
      await cdp.send("Emulation.setDeviceMetricsOverride", {
        width: vp.width,
        height: vp.height,
        deviceScaleFactor: vp.dpr,
        mobile: vp.mobile,
      });
      await navigateAndWait(cdp, `${WEB_BASE}${route}`, state);
      const checkNG = role === "MEMBER" && vp.name === "1440x900" && PUBLIC_NONGOAL_ROUTES.includes(route);
      const metrics = await cdp.eval(AUDIT_PAGE_JS(vp.mobile, checkNG));
      const entry = {
        role,
        route,
        viewport: vp.name,
        httpStatus: state.docStatus,
        is404: metrics.is404,
        finalUrl: metrics.finalUrl,
        overflowPx: metrics.overflowPx,
        scrollWidth: metrics.scrollWidth,
        innerWidth: metrics.vw,
        smallFontsCount: metrics.smallFonts.length,
        smallFonts: metrics.smallFonts,
        smallInputsCount: metrics.smallInputs.length,
        smallInputs: metrics.smallInputs,
        smallTargetsCount: metrics.smallTargets.length,
        smallTargets: metrics.smallTargets,
        totalImages: metrics.totalImages,
        brokenImagesCount: metrics.brokenImages.length,
        brokenImages: metrics.brokenImages,
        consoleErrorsCount: state.consoleErrors.length,
        consoleErrors: [...state.consoleErrors],
        pageErrorsCount: state.pageErrors.length,
        pageErrors: [...state.pageErrors],
        cspViolationsCount: state.cspViolations.length,
        cspViolations: [...state.cspViolations],
        hydrationIssuesCount: state.hydrationIssues.length,
        hydrationIssues: [...state.hydrationIssues],
        failedAssets: [...state.failedAssets],
        viewportMeta: metrics.viewportMeta,
        appleIconHref: metrics.appleIconHref,
        manifestHref: metrics.manifestHref,
      };
      report.entries.push(entry);
      if (metrics.nonGoalHits?.length > 0) {
        report.nonGoalFindings.push({ route, hits: metrics.nonGoalHits });
      }
      if (metrics.viewportMeta?.includes("viewport-fit=cover")) {
        pwa.viewportFitCover = true;
      }
      if (metrics.appleIconHref && !pwa.appleTouchIcon) {
        const iconUrl = metrics.appleIconHref.startsWith("http")
          ? metrics.appleIconHref
          : `${WEB_BASE}${metrics.appleIconHref}`;
        const ir = await fetch(iconUrl).catch(() => null);
        pwa.appleTouchIcon = { href: metrics.appleIconHref, status: ir?.status || 0 };
      }

      const flags = [];
      if (entry.httpStatus === 404 || entry.is404) flags.push("404");
      if (entry.overflowPx > 0) flags.push(`OVF:+${entry.overflowPx}px`);
      if (entry.smallFontsCount > 0) flags.push(`FONT<12:${entry.smallFontsCount}`);
      if (entry.smallInputsCount > 0) flags.push(`INP<16:${entry.smallInputsCount}`);
      if (entry.smallTargetsCount > 0) flags.push(`TGT<44:${entry.smallTargetsCount}`);
      if (entry.brokenImagesCount > 0) flags.push(`BRKIMG:${entry.brokenImagesCount}`);
      if (entry.consoleErrorsCount > 0) flags.push(`CONERR:${entry.consoleErrorsCount}`);
      if (entry.pageErrorsCount > 0) flags.push(`PGERR:${entry.pageErrorsCount}`);
      if (entry.cspViolationsCount > 0) flags.push(`CSP:${entry.cspViolationsCount}`);
      if (entry.hydrationIssuesCount > 0) flags.push(`HYD:${entry.hydrationIssuesCount}`);
      const badge = flags.length === 0 ? "PASS" : flags.join(" ");
      console.log(`[${vp.name}] [${role}] ${route} (HTTP ${entry.httpStatus ?? "?"}) => ${badge}`);
    }

    // 1. Guest auth routes across all 4 viewports
    for (const vp of VIEWPORTS) {
      for (const route of GUEST_ROUTES) {
        await auditRoute("GUEST", route, vp);
      }
    }

    // 2. Login as bunda_rina & audit member routes
    const rinaLanded = await uiLogin(cdp, "bunda_rina", "Kofu1234", state);
    console.log(`\nLogged in as bunda_rina -> landed at ${rinaLanded}\n`);
    for (const vp of VIEWPORTS) {
      for (const route of MEMBER_ROUTES) {
        await auditRoute("MEMBER", route, vp);
      }
    }

    // 3. Clear cookies/storage & login as admin_kofu
    await cdp.send("Network.clearBrowserCookies");
    await cdp.eval(`localStorage.clear(); sessionStorage.clear();`);
    const adminLanded = await uiLogin(cdp, "admin_kofu", "Kofu1234", state);
    console.log(`\nLogged in as admin_kofu -> landed at ${adminLanded}\n`);
    for (const vp of VIEWPORTS) {
      for (const route of ADMIN_ROUTES) {
        await auditRoute("ADMIN", route, vp);
      }
    }

    await closeTab(DEBUG_PORT, tab.id);
    cdp.close();
  } finally {
    chrome.kill("SIGKILL");
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true });
    } catch {}
  }

  // Compute summary stats
  const sum = (fn) => report.entries.reduce((acc, e) => acc + fn(e), 0);
  const countPages = (fn) => report.entries.filter(fn).length;
  report.summary = {
    totalChecks: report.entries.length,
    routes404: [...new Set(report.entries.filter((e) => e.httpStatus === 404 || e.is404).map((e) => e.route))],
    overflowChecks: countPages((e) => e.overflowPx > 0),
    smallFontIssues: sum((e) => e.smallFontsCount),
    smallFontChecks: countPages((e) => e.smallFontsCount > 0),
    smallInputIssues: sum((e) => e.smallInputsCount),
    smallInputChecks: countPages((e) => e.smallInputsCount > 0),
    smallTargetIssues: sum((e) => e.smallTargetsCount),
    smallTargetChecks: countPages((e) => e.smallTargetsCount > 0),
    brokenImageIssues: sum((e) => e.brokenImagesCount),
    consoleErrorIssues: sum((e) => e.consoleErrorsCount),
    pageErrorIssues: sum((e) => e.pageErrorsCount),
    cspViolationIssues: sum((e) => e.cspViolationsCount),
    hydrationIssues: sum((e) => e.hydrationIssuesCount),
    nonGoalHits: report.nonGoalFindings.length,
  };

  console.log("\n=== RINGKASAN Q1B iOS SAFARI & RESPONSIVE AUDIT ===");
  console.log(JSON.stringify({ pwa: report.pwa, summary: report.summary, nonGoalFindings: report.nonGoalFindings }, null, 2));

  const scriptDir = path.dirname(fileURLToPath(import.meta.url));
  const outPath = path.join(scriptDir, "q1_ios_audit_results.json");
  fs.writeFileSync(outPath, JSON.stringify(report, null, 2));
  console.log(`Saved report: ${outPath}`);
}

main().catch((err) => {
  console.error("Audit gagal:", err);
  process.exit(1);
});
