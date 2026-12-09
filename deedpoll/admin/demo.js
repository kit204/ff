// Demo mode: when the admin is opened without the server (a static preview), it runs on sample data
// held in the browser. It answers the same requests as the server; nothing is saved.
(function (root) {
  "use strict";
  const STATUS_NAME = { awaiting_payment: "Not paid", paid: "To proof", proof_sent: "Waiting on customer", approved: "To print", printed: "To post", posted: "Posted", cancelled: "Cancelled", refunded: "Refunded" };
  const PLANS = { essential: { name: "Essential", originals: 1, pence: 1500 }, complete: { name: "Complete", originals: 5, pence: 3900 }, premium: { name: "Premium", originals: 10, pence: 5900 } };
  const TABS = { all: null, paid: ["paid"], proof_sent: ["proof_sent"], approved: ["approved"], printed: ["printed"], posted: ["posted"], awaiting_payment: ["awaiting_payment"], closed: ["cancelled", "refunded"] };
  const now = () => new Date().toISOString();
  const money = (p) => `£${(p / 100).toFixed(2)}`;
  const total = (plan, delivery) => PLANS[plan].pence + (plan === "premium" ? 0 : delivery === "nextday" ? 1000 : 299);

  const data = root.SampleData.make(Date.now());
  data.orders.forEach((o, i) => { o.id = i + 1; o.ref = `SDP-${10000 + o.id}`; });
  const shape = (o) => ({ ...o, status_name: STATUS_NAME[o.status], plan_name: PLANS[o.plan].name, originals: PLANS[o.plan].originals, events: [...o.events].reverse() });
  const byRef = (ref) => data.orders.find((o) => o.ref.toLowerCase() === String(ref).toLowerCase());
  const cutoff = () => new Date(Date.now() - 3600e3).toISOString();
  const abandoned = () => data.carts.filter((c) => c.updated_at < cutoff()).sort((a, b) => (a.updated_at < b.updated_at ? 1 : -1));

  function summary() {
    const stages = {};
    for (const s of ["paid", "proof_sent", "approved", "printed"]) {
      const rows = data.orders.filter((o) => o.status === s)
        .sort((a, b) => (a.delivery === "nextday") === (b.delivery === "nextday") ? (a.paid_at < b.paid_at ? -1 : 1) : a.delivery === "nextday" ? -1 : 1);
      stages[s] = { name: STATUS_NAME[s], count: rows.length, nextday: rows.filter((o) => o.delivery === "nextday").length, orders: rows.slice(0, 4) };
    }
    const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" });
    const days = []; for (let i = 29; i >= 0; i--) days.push(fmt.format(new Date(Date.now() - i * 864e5)));
    const by = Object.fromEntries(days.map((d) => [d, { orders: 0, takings: 0, abandoned: 0 }]));
    for (const o of data.orders) { const d = o.paid_at && fmt.format(new Date(o.paid_at)); if (by[d] && o.status !== "cancelled") { by[d].orders++; if (o.status !== "refunded") by[d].takings += o.total_pence; } }
    const ab = abandoned();
    for (const c of ab) { const d = fmt.format(new Date(c.created_at)); if (by[d]) by[d].abandoned++; }
    return { stages, days: days.map((d) => ({ date: d, ...by[d] })), abandoned: ab.slice(0, 5), abandonedCount: ab.length, abandonedValue: ab.reduce((s, c) => s + c.total_pence, 0), abandonedOpen: ab.filter((c) => !c.contacted_at).length, stripe: false };
  }

  function list(q) {
    const tab = q.get("tab") in TABS ? q.get("tab") : "all";
    const s = (q.get("q") || "").trim().toLowerCase();
    const match = (o) => {
      const hay = [o.ref, o.new_name, o.old_name, o.email, o.postcode].join(" ").toLowerCase();
      return !s || hay.includes(s) || hay.replace(/\s/g, "").includes(s.replace(/\s/g, ""));
    };
    const found = data.orders.filter(match);
    const counts = Object.fromEntries(Object.entries(TABS).map(([k, sts]) => [k, found.filter((o) => !sts || sts.includes(o.status)).length]));
    const rows = found.filter((o) => !TABS[tab] || TABS[tab].includes(o.status)).sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
    const offset = Number(q.get("offset")) || 0;
    return { tab, counts, total: rows.length, offset, orders: rows.slice(offset, offset + 50).map(shape) };
  }

  function patch(o, body) {
    const t = now();
    if (body.status && body.status !== o.status) {
      o.events.push({ at: t, text: `${STATUS_NAME[o.status]} → ${STATUS_NAME[body.status]}` });
      if (body.status === "posted") o.posted_at = t;
      o.status = body.status;
    }
    if (body.details) {
      const d = body.details;
      const map = { who: d.who, parent_name: d.parentName, old_name: d.oldName, new_name: d.newName, email: d.email, british: d.britishCitizen, addr1: d.address?.line1, town: d.address?.town, postcode: d.address?.postcode?.toUpperCase() };
      const changed = Object.entries(map).filter(([k, v]) => v !== undefined && String(v) !== String(o[k]));
      changed.forEach(([k, v]) => (o[k] = v));
      if (changed.length) o.events.push({ at: t, text: `Details edited (${changed.map(([k]) => k.replace("_", " ")).join(", ")})` });
    }
    if (body.tracking !== undefined && body.tracking !== (o.tracking || "")) { o.tracking = body.tracking; o.events.push({ at: t, text: body.tracking ? `Tracking number ${body.tracking}` : "Tracking number removed" }); }
    if (body.notes !== undefined) o.notes = body.notes;
    if (body.event) o.events.push({ at: t, text: body.event });
    o.updated_at = t;
    return shape(o);
  }

  async function request(method, path, body) {
    const url = new URL(path, "http://demo");
    const p = url.pathname;
    const ok = (d) => ({ status: 200, data: d });
    if (p === "/admin/api/session" || p === "/admin/api/logout" || p === "/admin/api/login") return ok({ ok: true });
    if (p === "/admin/api/summary") return ok(summary());
    if (p === "/admin/api/orders" && method === "GET") return ok(list(url.searchParams));
    if (p === "/admin/api/orders" && method === "POST") {
      const id = data.orders.length + 1, t = now(), paid = body.status !== "awaiting_payment";
      const o = { id, ref: `SDP-${10000 + id}`, created_at: t, updated_at: t, status: paid ? "paid" : "awaiting_payment", source: "manual", who: body.who === "child" ? "child" : "self",
        parent_name: body.parentName || "", old_name: body.oldName, new_name: body.newName, addr1: body.address.line1, town: body.address.town, postcode: body.address.postcode.toUpperCase(),
        british: body.britishCitizen !== false, email: body.email, plan: body.plan, delivery: body.plan === "premium" ? "nextday" : body.delivery, total_pence: total(body.plan, body.delivery), paid_at: paid ? t : null, tracking: "", notes: "", events: [] };
      o.events.push({ at: t, text: paid ? `Made in the admin, paid ${money(o.total_pence)} by phone or bank transfer` : "Made in the admin, not paid yet" });
      data.orders.push(o);
      return ok(shape(o));
    }
    let m = /^\/admin\/api\/orders\/(SDP-\d+)$/i.exec(p);
    if (m) { const o = byRef(m[1]); if (!o) return { status: 404, data: { error: "Not found" } }; return ok(method === "PATCH" ? patch(o, body) : shape(o)); }
    if (p === "/admin/api/carts") return ok({ carts: abandoned().map((c) => ({ ...c, plan_name: PLANS[c.plan].name })) });
    m = /^\/admin\/api\/carts\/(.+)$/.exec(p);
    if (m) {
      const i = data.carts.findIndex((c) => c.id === m[1]);
      if (i < 0) return { status: 404, data: { error: "Not found" } };
      if (method === "DELETE") data.carts.splice(i, 1); else data.carts[i].contacted_at = body.contacted ? now() : null;
      return ok({ ok: true });
    }
    return { status: 404, data: { error: "Not found" } };
  }
  root.DemoApi = { request };
})(window);
