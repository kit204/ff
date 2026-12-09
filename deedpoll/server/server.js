// Simply Deed Poll: the website, the order API and the admin, in one small Node server.
// No packages to install: it uses Node's built-in http, crypto and SQLite (Node 22.5 or later).
//
//   npm run set-password     set the admin password (once)
//   npm start                serve on http://localhost:3000 (PORT to change)
//
// Settings, all optional, as environment variables:
//   PORT                     default 3000
//   SITE_URL                 the public address, e.g. https://simplydeedpoll.co.uk (used for Stripe's return links)
//   COOKIE_SECURE=1          send the admin cookie over HTTPS only (set this in production)
//   STRIPE_SECRET_KEY        turns on card payments through Stripe Checkout
//   STRIPE_WEBHOOK_SECRET    lets Stripe tell us when an order has been paid
//   TRUST_PROXY=1            read the visitor's address from X-Forwarded-For (behind a proxy)
//   DATA_DIR                 where the database lives (default ./data)
"use strict";
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { db, now, refFor } = require("./db");
const auth = require("./auth");
const rules = require("./rules");

const ROOT = path.join(__dirname, "..");
const PORT = Number(process.env.PORT) || 3000;
const SITE_URL = (process.env.SITE_URL || `http://localhost:${PORT}`).replace(/\/$/, "");
const SECURE = process.env.COOKIE_SECURE === "1";
const STRIPE_KEY = process.env.STRIPE_SECRET_KEY || "";
const STRIPE_WEBHOOK_SECRET = process.env.STRIPE_WEBHOOK_SECRET || "";
const CART_DAYS = 30; // part-finished orders are deleted after this many days
const ABANDONED_AFTER_MIN = 60; // a cart counts as abandoned after an hour without a payment

const STATUSES = ["awaiting_payment", "paid", "proof_sent", "approved", "printed", "posted", "cancelled", "refunded"];
const STATUS_NAME = {
  awaiting_payment: "Not paid", paid: "To proof", proof_sent: "Waiting on customer", approved: "To print",
  printed: "To post", posted: "Posted", cancelled: "Cancelled", refunded: "Refunded",
};

/* ---------------- small helpers ---------------- */
const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon", ".woff2": "font/woff2" };
const SITE_CSP = "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; font-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'";
const ADMIN_CSP = SITE_CSP;

function headers(res, extra = {}) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "same-origin");
  res.setHeader("X-Frame-Options", "DENY");
  if (SECURE) res.setHeader("Strict-Transport-Security", "max-age=31536000");
  for (const [k, v] of Object.entries(extra)) res.setHeader(k, v);
}
function send(res, status, body, type = "application/json; charset=utf-8", extra = {}) {
  headers(res, { "Content-Type": type, "Cache-Control": "no-store", ...extra });
  res.writeHead(status);
  res.end(typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}
const json = (res, status, obj) => send(res, status, obj);
const ipOf = (req) => (process.env.TRUST_PROXY === "1" && String(req.headers["x-forwarded-for"] || "").split(",")[0].trim()) || req.socket.remoteAddress || "?";

function readBody(req, limit = 20000) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on("data", (c) => { size += c.length; if (size > limit) { reject(Object.assign(new Error("too big"), { status: 413 })); req.destroy(); } else chunks.push(c); });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}
async function readJson(req) {
  const raw = await readBody(req);
  try { return JSON.parse(raw.toString("utf8") || "{}"); } catch { throw Object.assign(new Error("bad json"), { status: 400 }); }
}

// A simple per-address limit for the public endpoints.
const hits = new Map();
function tooMany(ip, key, max, perMs) {
  const k = `${key}:${ip}`; const t = Date.now();
  const list = (hits.get(k) || []).filter((x) => t - x < perMs);
  list.push(t); hits.set(k, list);
  return list.length > max;
}

/* ---------------- static files ---------------- */
// Only these paths are served; the server code, the database and the docs never are.
const PUBLIC = /^\/(?:(?:index|guarantee|refunds|terms|privacy)\.html|app\.js|styles\.css|(?:brand|fonts)\/[\w.-]+|admin\/(?:[\w-]+\.(?:html|js|css))?)$/;
function serveStatic(req, res, urlPath) {
  let p = urlPath === "/" ? "/index.html" : urlPath;
  if (p === "/admin" ) { res.writeHead(301, { Location: "/admin/" }); return res.end(); }
  if (!PUBLIC.test(p)) return false;
  if (p === "/admin/") p = "/admin/index.html";
  const file = path.join(ROOT, p);
  if (!file.startsWith(ROOT + path.sep)) return false;
  let data;
  try { data = fs.readFileSync(file); } catch { return false; }
  const ext = path.extname(file);
  if (p === "/index.html") data = Buffer.from(data.toString("utf8").replace('<meta name="sdp-api" content="">', '<meta name="sdp-api" content="/api">'));
  const isAdmin = p.startsWith("/admin/");
  headers(res, {
    "Content-Type": TYPES[ext] || "application/octet-stream",
    "Cache-Control": ext === ".woff2" || p.startsWith("/brand/") ? "public, max-age=604800" : "no-cache",
    ...(ext === ".html" ? { "Content-Security-Policy": isAdmin ? ADMIN_CSP : SITE_CSP } : {}),
    ...(isAdmin ? { "X-Robots-Tag": "noindex, nofollow" } : {}),
  });
  res.writeHead(200);
  res.end(data);
  return true;
}

/* ---------------- orders ---------------- */
function addEvent(orderId, text) {
  db.prepare("INSERT INTO order_events(order_id, at, text) VALUES (?, ?, ?)").run(orderId, now(), text);
}
function insertOrder(o, { status, source, cartId }) {
  const t = now();
  const r = db.prepare(`INSERT INTO orders (created_at, updated_at, status, source, who, parent_name, old_name, new_name, addr1, town, postcode, british, email, plan, delivery, total_pence, cart_id, paid_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
    t, t, status, source, o.who, o.parent_name, o.old_name, o.new_name, o.addr1, o.town, o.postcode, o.british, o.email, o.plan, o.delivery, o.total_pence, cartId || null, status === "paid" ? t : null);
  const id = Number(r.lastInsertRowid);
  db.prepare("UPDATE orders SET ref = ? WHERE id = ?").run(refFor(id), id);
  return id;
}
const orderRow = (where, ...args) => db.prepare(`SELECT * FROM orders WHERE ${where}`).get(...args);
function shapeOrder(o) {
  if (!o) return null;
  const plan = rules.PLANS[o.plan];
  return { ...o, british: !!o.british, status_name: STATUS_NAME[o.status], plan_name: plan?.name, originals: plan?.originals };
}

function markPaid(id, via) {
  const o = orderRow("id = ?", id);
  if (!o || o.status !== "awaiting_payment") return;
  db.prepare("UPDATE orders SET status = 'paid', paid_at = ?, updated_at = ? WHERE id = ?").run(now(), now(), id);
  addEvent(id, `Paid ${money(o.total_pence)} ${via}`);
}
const money = (p) => `£${(p / 100).toFixed(2)}`;

/* ---------------- Stripe ---------------- */
async function stripeCheckout(o, id) {
  const p = rules.price(o.plan, o.delivery);
  const form = new URLSearchParams({
    mode: "payment",
    customer_email: o.email,
    client_reference_id: refFor(id),
    "metadata[order_id]": String(id),
    success_url: `${SITE_URL}/?paid=${refFor(id)}#order`,
    cancel_url: `${SITE_URL}/#order`,
    "line_items[0][quantity]": "1",
    "line_items[0][price_data][currency]": "gbp",
    "line_items[0][price_data][unit_amount]": String(p.plan.pence),
    "line_items[0][price_data][product_data][name]": `${p.plan.name} deed poll (${p.plan.originals} original${p.plan.originals > 1 ? "s" : ""})`,
  });
  if (p.postagePence > 0) {
    form.set("line_items[1][quantity]", "1");
    form.set("line_items[1][price_data][currency]", "gbp");
    form.set("line_items[1][price_data][unit_amount]", String(p.postagePence));
    form.set("line_items[1][price_data][product_data][name]", rules.DELIVERY[p.delivery].name);
  }
  const r = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: { Authorization: `Bearer ${STRIPE_KEY}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: form,
  });
  const data = await r.json();
  if (!r.ok || !data.url) throw new Error(`Stripe: ${data.error?.message || r.status}`);
  db.prepare("UPDATE orders SET stripe_session = ? WHERE id = ?").run(data.id, id);
  return data.url;
}
// Stripe signs each webhook: t=timestamp, v1=HMAC-SHA256 of "timestamp.body" with the webhook secret.
function stripeSignatureOk(raw, header) {
  if (!STRIPE_WEBHOOK_SECRET || !header) return false;
  const parts = Object.fromEntries(String(header).split(",").map((kv) => kv.split("=")).filter((x) => x.length === 2).map(([k, v]) => [k, v]));
  const sigs = String(header).split(",").filter((kv) => kv.startsWith("v1=")).map((kv) => kv.slice(3));
  const t = Number(parts.t);
  if (!t || Math.abs(Date.now() / 1000 - t) > 300) return false;
  const want = crypto.createHmac("sha256", STRIPE_WEBHOOK_SECRET).update(`${t}.${raw}`).digest("hex");
  return sigs.some((s) => s.length === want.length && crypto.timingSafeEqual(Buffer.from(s), Buffer.from(want)));
}

/* ---------------- public API ---------------- */
async function publicApi(req, res, p) {
  const ip = ipOf(req);
  if (req.method === "POST" && p === "/api/cart") {
    if (tooMany(ip, "cart", 120, 3600e3)) return json(res, 429, { error: "Too many requests" });
    const body = await readJson(req);
    const cartId = String(body.cartId || "");
    if (!/^[\w-]{16,64}$/.test(cartId)) return json(res, 400, { error: "cartId" });
    const { order: o, errors } = rules.readOrder(body, false);
    if (!o.email || errors.includes("email")) return json(res, 200, { ok: false }); // nothing we could follow up on
    const existing = db.prepare("SELECT order_id FROM carts WHERE id = ?").get(cartId);
    if (existing?.order_id) return json(res, 200, { ok: true });
    const t = now();
    db.prepare(`INSERT INTO carts (id, created_at, updated_at, step, who, parent_name, old_name, new_name, addr1, town, postcode, british, email, plan, delivery, total_pence)
      VALUES (?, ?, ?, 'package', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET updated_at = excluded.updated_at, who = excluded.who, parent_name = excluded.parent_name, old_name = excluded.old_name,
        new_name = excluded.new_name, addr1 = excluded.addr1, town = excluded.town, postcode = excluded.postcode, british = excluded.british,
        email = excluded.email, plan = excluded.plan, delivery = excluded.delivery, total_pence = excluded.total_pence`).run(
      cartId, t, t, o.who, o.parent_name, o.old_name, o.new_name, o.addr1, o.town, o.postcode, o.british, o.email, o.plan, o.delivery, o.total_pence);
    return json(res, 200, { ok: true });
  }

  if (req.method === "POST" && p === "/api/checkout") {
    if (tooMany(ip, "checkout", 30, 3600e3)) return json(res, 429, { error: "Too many requests" });
    const body = await readJson(req);
    const { order: o, errors } = rules.readOrder(body, true);
    if (errors.length) return json(res, 422, { error: "Please check your details", fields: errors });
    const cartId = /^[\w-]{16,64}$/.test(String(body.cartId || "")) ? String(body.cartId) : null;
    const id = insertOrder(o, { status: "awaiting_payment", source: "web", cartId });
    addEvent(id, "Order placed on the website");
    if (cartId) {
      const t = now();
      db.prepare(`INSERT INTO carts (id, created_at, updated_at, step, email, plan, delivery, total_pence, order_id) VALUES (?, ?, ?, 'payment', ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET step = 'payment', updated_at = excluded.updated_at, order_id = excluded.order_id, plan = excluded.plan, delivery = excluded.delivery, total_pence = excluded.total_pence`)
        .run(cartId, t, t, o.email, o.plan, o.delivery, o.total_pence, id);
    }
    if (!STRIPE_KEY) return json(res, 200, { ref: refFor(id), url: null });
    try {
      return json(res, 200, { ref: refFor(id), url: await stripeCheckout(o, id) });
    } catch (err) {
      console.error(err.message);
      return json(res, 502, { error: "Payment page unavailable" });
    }
  }

  if (req.method === "POST" && p === "/api/stripe/webhook") {
    const raw = (await readBody(req, 1e6)).toString("utf8");
    if (!stripeSignatureOk(raw, req.headers["stripe-signature"])) return json(res, 400, { error: "signature" });
    const event = JSON.parse(raw);
    if (event.type === "checkout.session.completed" && event.data?.object?.payment_status === "paid") {
      const s = event.data.object;
      const o = orderRow("stripe_session = ?", s.id) || orderRow("id = ?", Number(s.metadata?.order_id));
      if (o) markPaid(o.id, "by card (Stripe)");
    }
    return json(res, 200, { received: true });
  }
  return json(res, 404, { error: "Not found" });
}

/* ---------------- admin API ---------------- */
const ABANDONED_SQL = `FROM carts c LEFT JOIN orders o ON o.id = c.order_id
  WHERE (c.order_id IS NULL OR o.status = 'awaiting_payment') AND c.updated_at < ?`;
const abandonedCutoff = () => new Date(Date.now() - ABANDONED_AFTER_MIN * 60e3).toISOString();

function summary() {
  const stages = {};
  for (const s of ["paid", "proof_sent", "approved", "printed"]) {
    const rows = db.prepare(`SELECT ref, new_name, plan, delivery, created_at, paid_at, updated_at FROM orders WHERE status = ? ORDER BY CASE delivery WHEN 'nextday' THEN 0 ELSE 1 END, COALESCE(paid_at, created_at) LIMIT 4`).all(s);
    const c = db.prepare("SELECT COUNT(*) n, SUM(delivery = 'nextday') nd FROM orders WHERE status = ?").get(s);
    stages[s] = { name: STATUS_NAME[s], count: c.n, nextday: c.nd || 0, orders: rows };
  }
  // the last 30 days, by UK calendar day
  const days = [];
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" });
  const today = new Date();
  for (let i = 29; i >= 0; i--) days.push(fmt.format(new Date(today.getTime() - i * 86400e3)));
  const since = new Date(today.getTime() - 31 * 86400e3).toISOString();
  const byDay = Object.fromEntries(days.map((d) => [d, { orders: 0, takings: 0, abandoned: 0 }]));
  for (const r of db.prepare("SELECT paid_at, total_pence, status FROM orders WHERE paid_at IS NOT NULL AND paid_at >= ?").all(since)) {
    const d = fmt.format(new Date(r.paid_at));
    if (byDay[d] && r.status !== "cancelled") { byDay[d].orders++; if (r.status !== "refunded") byDay[d].takings += r.total_pence; }
  }
  for (const r of db.prepare(`SELECT c.created_at ${ABANDONED_SQL} AND c.created_at >= ?`).all(abandonedCutoff(), since)) {
    const d = fmt.format(new Date(r.created_at));
    if (byDay[d]) byDay[d].abandoned++;
  }
  const abandoned = db.prepare(`SELECT c.id, c.email, c.new_name, c.old_name, c.plan, c.total_pence, c.step, c.updated_at, c.contacted_at ${ABANDONED_SQL} ORDER BY c.updated_at DESC LIMIT 5`).all(abandonedCutoff());
  const ab = db.prepare(`SELECT COUNT(*) n, SUM(c.total_pence) v, SUM(c.contacted_at IS NULL) open ${ABANDONED_SQL}`).get(abandonedCutoff());
  return { stages, days: days.map((d) => ({ date: d, ...byDay[d] })), abandoned, abandonedCount: ab.n, abandonedValue: ab.v || 0, abandonedOpen: ab.open || 0, stripe: !!STRIPE_KEY };
}

const TABS = { all: null, paid: ["paid"], proof_sent: ["proof_sent"], approved: ["approved"], printed: ["printed"], posted: ["posted"], awaiting_payment: ["awaiting_payment"], closed: ["cancelled", "refunded"] };
function listOrders(q) {
  const tab = TABS[q.get("tab")] !== undefined ? q.get("tab") : "all";
  const search = rules.clean(q.get("q"), 80);
  const offset = Math.max(0, Number(q.get("offset")) || 0);
  const where = []; const args = [];
  if (search) {
    where.push("(ref LIKE ? OR new_name LIKE ? OR old_name LIKE ? OR email LIKE ? OR REPLACE(postcode,' ','') LIKE ?)");
    const like = `%${search}%`;
    args.push(like, like, like, like, `%${search.replace(/\s+/g, "")}%`);
  }
  const counts = {};
  for (const [k, sts] of Object.entries(TABS)) {
    const w = [...where]; const a = [...args];
    if (sts) { w.push(`status IN (${sts.map(() => "?").join(",")})`); a.push(...sts); }
    counts[k] = db.prepare(`SELECT COUNT(*) n FROM orders ${w.length ? "WHERE " + w.join(" AND ") : ""}`).get(...a).n;
  }
  if (TABS[tab]) { where.push(`status IN (${TABS[tab].map(() => "?").join(",")})`); args.push(...TABS[tab]); }
  const rows = db.prepare(`SELECT * FROM orders ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY created_at DESC LIMIT 50 OFFSET ?`).all(...args, offset);
  return { tab, counts, total: counts[tab], offset, orders: rows.map(shapeOrder) };
}

const EDITABLE = ["who", "parent_name", "old_name", "new_name", "addr1", "town", "postcode", "british", "email"];
function patchOrder(id, body) {
  const o = orderRow("id = ?", id);
  if (!o) return { status: 404, body: { error: "Not found" } };
  const sets = []; const args = []; const notes = [];
  if (body.status !== undefined) {
    if (!STATUSES.includes(body.status)) return { status: 400, body: { error: "status" } };
    if (body.status !== o.status) {
      sets.push("status = ?"); args.push(body.status);
      if (body.status === "posted") { sets.push("posted_at = ?"); args.push(now()); }
      if (body.status === "paid" && !o.paid_at) { sets.push("paid_at = ?"); args.push(now()); }
      notes.push(`${STATUS_NAME[o.status]} → ${STATUS_NAME[body.status]}`);
    }
  }
  if (body.details) {
    const merged = {
      who: o.who, parentName: o.parent_name, oldName: o.old_name, newName: o.new_name,
      address: { line1: o.addr1, town: o.town, postcode: o.postcode }, britishCitizen: !!o.british, email: o.email,
      plan: o.plan, delivery: o.delivery,
    };
    const d = body.details;
    for (const [k, v] of Object.entries({ who: d.who, parentName: d.parentName, oldName: d.oldName, newName: d.newName, britishCitizen: d.britishCitizen, email: d.email })) if (v !== undefined) merged[k] = v;
    if (d.address) merged.address = { ...merged.address, ...d.address };
    const { order: n, errors } = rules.readOrder(merged, true);
    if (errors.length) return { status: 422, body: { error: "Please check the details", fields: errors } };
    const changed = EDITABLE.filter((k) => String(n[k]) !== String(o[k]));
    for (const k of changed) { sets.push(`${k} = ?`); args.push(n[k]); }
    if (changed.length) notes.push(`Details edited (${changed.map((k) => k.replace("_", " ")).join(", ")})`);
  }
  if (body.tracking !== undefined) {
    const t = rules.clean(body.tracking, 40);
    if (t !== o.tracking) { sets.push("tracking = ?"); args.push(t); notes.push(t ? `Tracking number ${t}` : "Tracking number removed"); }
  }
  if (body.notes !== undefined) { sets.push("notes = ?"); args.push(String(body.notes).slice(0, 4000)); }
  if (body.event) notes.push(rules.clean(body.event, 200));
  if (sets.length) db.prepare(`UPDATE orders SET ${sets.join(", ")}, updated_at = ? WHERE id = ?`).run(...args, now(), id);
  for (const n of notes) addEvent(id, n);
  return { status: 200, body: orderDetail(id) };
}
function orderDetail(id) {
  const o = shapeOrder(orderRow("id = ?", id));
  if (!o) return null;
  o.events = db.prepare("SELECT at, text FROM order_events WHERE order_id = ? ORDER BY at DESC, id DESC").all(id);
  return o;
}
const idFromRef = (ref) => { const m = /^SDP-(\d+)$/i.exec(ref || ""); return m ? Number(m[1]) - 10000 : 0; };

async function adminApi(req, res, p, q) {
  const ip = ipOf(req);
  if (p === "/admin/api/login" && req.method === "POST") {
    if (auth.lockedOut(ip)) return json(res, 429, { error: "Too many attempts. Try again in 15 minutes." });
    const { password } = await readJson(req);
    const stored = auth.storedHash();
    if (!stored) return json(res, 503, { error: "No admin password has been set. Run npm run set-password on the server." });
    if (!auth.checkPassword(String(password || ""), stored)) { auth.noteFail(ip); return json(res, 401, { error: "That password isn't right." }); }
    auth.clearFails(ip);
    return send(res, 200, { ok: true }, undefined, { "Set-Cookie": auth.cookie(auth.createSession(), SECURE) });
  }
  if (!auth.sessionOk(req)) return json(res, 401, { error: "Signed out" });
  // Every change must come from our own admin script (a header other sites can't send without permission).
  if (req.method !== "GET" && req.headers["x-sdp"] !== "1") return json(res, 403, { error: "Forbidden" });

  if (p === "/admin/api/logout" && req.method === "POST") { auth.endSession(req); return send(res, 200, { ok: true }, undefined, { "Set-Cookie": auth.cookie("", SECURE) }); }
  if (p === "/admin/api/session") return json(res, 200, { ok: true });
  if (p === "/admin/api/summary") return json(res, 200, summary());
  if (p === "/admin/api/orders" && req.method === "GET") return json(res, 200, listOrders(q));
  if (p === "/admin/api/orders" && req.method === "POST") {
    const body = await readJson(req);
    const { order: o, errors } = rules.readOrder(body, true);
    if (errors.length) return json(res, 422, { error: "Please check the details", fields: errors });
    const status = body.status === "awaiting_payment" ? "awaiting_payment" : "paid";
    const id = insertOrder(o, { status, source: "manual" });
    addEvent(id, status === "paid" ? `Made in the admin, paid ${money(o.total_pence)} by phone or bank transfer` : "Made in the admin, not paid yet");
    return json(res, 200, orderDetail(id));
  }
  let m = /^\/admin\/api\/orders\/(SDP-\d+)$/i.exec(p);
  if (m) {
    const id = idFromRef(m[1]);
    if (req.method === "GET") { const o = orderDetail(id); return o ? json(res, 200, o) : json(res, 404, { error: "Not found" }); }
    if (req.method === "PATCH") { const r = patchOrder(id, await readJson(req)); return json(res, r.status, r.body); }
  }
  if (p === "/admin/api/carts" && req.method === "GET") {
    const rows = db.prepare(`SELECT c.*, o.ref order_ref ${ABANDONED_SQL} ORDER BY c.updated_at DESC LIMIT 200`).all(abandonedCutoff());
    return json(res, 200, { carts: rows.map((c) => ({ ...c, british: !!c.british, plan_name: rules.PLANS[c.plan]?.name })) });
  }
  m = /^\/admin\/api\/carts\/([\w-]{16,64})$/.exec(p);
  if (m && req.method === "PATCH") {
    const { contacted } = await readJson(req);
    db.prepare("UPDATE carts SET contacted_at = ? WHERE id = ?").run(contacted ? now() : null, m[1]);
    return json(res, 200, { ok: true });
  }
  if (m && req.method === "DELETE") {
    db.prepare("DELETE FROM carts WHERE id = ?").run(m[1]);
    return json(res, 200, { ok: true });
  }
  return json(res, 404, { error: "Not found" });
}

/* ---------------- housekeeping ---------------- */
function purge() {
  const cut = new Date(Date.now() - CART_DAYS * 86400e3).toISOString();
  db.prepare("DELETE FROM carts WHERE updated_at < ? AND (order_id IS NULL OR order_id IN (SELECT id FROM orders WHERE status = 'awaiting_payment'))").run(cut);
  db.prepare("DELETE FROM sessions WHERE expires_at < ?").run(now());
}

/* ---------------- the server ---------------- */
const server = http.createServer(async (req, res) => {
  let url;
  try { url = new URL(req.url, "http://x"); } catch { return json(res, 400, { error: "Bad request" }); }
  const p = url.pathname;
  try {
    if (p.startsWith("/api/")) return await publicApi(req, res, p);
    if (p.startsWith("/admin/api/")) return await adminApi(req, res, p, url.searchParams);
    if ((req.method === "GET" || req.method === "HEAD") && serveStatic(req, res, p)) return;
    send(res, 404, "Not found", "text/plain; charset=utf-8");
  } catch (err) {
    if (!res.headersSent) json(res, err.status || 500, { error: err.status ? err.message : "Something went wrong" });
    if (!err.status) console.error(err);
  }
});

if (require.main === module) {
  purge();
  setInterval(purge, 6 * 3600e3).unref();
  server.listen(PORT, () => {
    console.log(`Simply Deed Poll running at http://localhost:${PORT}  (admin: /admin)`);
    if (!auth.storedHash()) console.log("No admin password yet: run  npm run set-password");
    if (!STRIPE_KEY) console.log("Payments: STRIPE_SECRET_KEY isn't set, so orders are saved as 'Not paid'.");
  });
}
module.exports = { server, summary, insertOrder, addEvent, STATUS_NAME };
