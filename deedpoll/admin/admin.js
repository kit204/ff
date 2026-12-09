// Simply Deed Poll admin: today's production line, orders, part-finished orders, the deed poll generator.
(() => {
  "use strict";
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = window.Deed.esc;
  const view = $("#view");

  const PLANS = { essential: { name: "Essential", originals: 1, pence: 1500 }, complete: { name: "Complete", originals: 5, pence: 3900 }, premium: { name: "Premium", originals: 10, pence: 5900 } };
  const FLOW = ["paid", "proof_sent", "approved", "printed", "posted"];
  const STATUS = { awaiting_payment: "Not paid", paid: "To proof", proof_sent: "Waiting on customer", approved: "To print", printed: "To post", posted: "Posted", cancelled: "Cancelled", refunded: "Refunded" };
  const NEXT = {
    awaiting_payment: { to: "paid", label: "Mark as paid", say: "Payment hasn't come through. Mark it paid once you've taken payment another way." },
    paid: { to: "proof_sent", label: "Proof sent", say: "Print a proof, save it as a PDF and email it to the customer." },
    proof_sent: { to: "approved", label: "Customer approved", say: "Waiting for the customer to say the proof is right." },
    approved: { to: "printed", label: "Printed", say: "Print the originals on deed paper." },
    printed: { to: "posted", label: "Posted", say: "Post the originals." },
  };
  const TAB_LIST = [["all", "All"], ["paid", "To proof"], ["proof_sent", "Waiting on customer"], ["approved", "To print"], ["printed", "To post"], ["posted", "Posted"], ["awaiting_payment", "Not paid"], ["closed", "Cancelled and refunded"]];

  /* ---------------- formatting ---------------- */
  const money = (p) => `£${(p / 100).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const moneyWhole = (p) => `£${Math.round(p / 100).toLocaleString("en-GB")}`;
  const int = (n) => n.toLocaleString("en-GB");
  const tz = { timeZone: "Europe/London" };
  const dayKey = (d) => new Intl.DateTimeFormat("en-CA", tz).format(d);
  function when(iso) {
    if (!iso) return "—";
    const d = new Date(iso), today = dayKey(new Date()), yest = dayKey(new Date(Date.now() - 864e5));
    const time = d.toLocaleTimeString("en-GB", { ...tz, hour: "2-digit", minute: "2-digit" });
    if (dayKey(d) === today) return `Today ${time}`;
    if (dayKey(d) === yest) return `Yesterday ${time}`;
    return `${d.toLocaleDateString("en-GB", { ...tz, day: "numeric", month: "short" })} ${time}`;
  }
  function ago(iso) {
    const m = Math.max(0, (Date.now() - new Date(iso)) / 60e3);
    if (m < 60) return `${Math.round(m)} min`;
    if (m < 48 * 60) return `${Math.round(m / 60)} h`;
    return `${Math.round(m / 1440)} days`;
  }
  const first = (name) => String(name || "").split(" ")[0];
  const planLine = (o) => `${PLANS[o.plan]?.name || o.plan}, ${PLANS[o.plan]?.originals} original${PLANS[o.plan]?.originals > 1 ? "s" : ""}`;
  const statusPill = (s) => `<span class="pill${s === "posted" ? " pill-good" : s === "awaiting_payment" ? " pill-warn" : s === "cancelled" || s === "refunded" ? " pill-quiet" : ""}">${esc(STATUS[s] || s)}</span>`;
  const nextDayPill = (o) => (o.delivery === "nextday" && FLOW.indexOf(o.status) >= 0 && o.status !== "posted" ? `<span class="pill pill-urgent">Next day</span>` : "");

  /* ---------------- data ---------------- */
  let DEMO = false;
  async function api(method, path, body) {
    if (DEMO) {
      const r = await window.DemoApi.request(method, path, body);
      if (r.status >= 400) throw Object.assign(new Error(r.data.error || "Error"), { status: r.status, data: r.data });
      return r.data;
    }
    const res = await fetch(path, {
      method, credentials: "same-origin",
      headers: { "X-SDP": "1", ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 && path !== "/admin/api/login") { showLogin(); throw Object.assign(new Error("Signed out"), { status: 401 }); }
    if (!res.ok) throw Object.assign(new Error(data.error || `Error ${res.status}`), { status: res.status, data });
    return data;
  }

  /* ---------------- sign in ---------------- */
  function showLogin() { $("#shell").hidden = true; $("#login").hidden = false; $("#password").focus(); }
  function showApp() { $("#login").hidden = true; $("#shell").hidden = false; route(); }
  $("#loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const err = $("#loginError"); err.hidden = true;
    try { await api("POST", "/admin/api/login", { password: $("#password").value }); $("#password").value = ""; showApp(); }
    catch (x) { err.textContent = x.message; err.hidden = false; }
  });
  $("#signOut").addEventListener("click", async () => { try { await api("POST", "/admin/api/logout"); } catch {} if (DEMO) location.hash = "#/today"; else showLogin(); });

  /* ---------------- shell ---------------- */
  const side = $("#side"), menuBtn = $("#menuBtn");
  menuBtn.addEventListener("click", () => { const open = !side.classList.contains("open"); side.classList.toggle("open", open); menuBtn.setAttribute("aria-expanded", String(open)); });
  side.addEventListener("click", (e) => { if (e.target.closest("a")) { side.classList.remove("open"); menuBtn.setAttribute("aria-expanded", "false"); } });
  $("#searchForm").addEventListener("submit", (e) => { e.preventDefault(); const q = $("#searchInput").value.trim(); location.hash = `#/orders?q=${encodeURIComponent(q)}`; });
  function setNav(key, title) {
    $$(".side-nav a").forEach((a) => (a.dataset.nav === key ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current")));
    $("#topTitle").textContent = title;
    document.title = `${title} | Simply Deed Poll admin`;
  }
  function loading(title) {
    view.innerHTML = `<div class="title-row"><div><h1>${esc(title)}</h1></div></div><div class="loading" aria-busy="true"><span class="bar" style="width:60%"></span><span class="bar" style="width:90%"></span><span class="bar" style="width:75%"></span></div>`;
  }
  function failed(err, retry) {
    if (err.status === 401) return;
    view.innerHTML = `<p class="error-box">Couldn't load this page: ${esc(err.message)}. <button class="text-btn" type="button" id="retry">Try again</button></p>`;
    $("#retry").addEventListener("click", retry);
  }

  /* ---------------- router ---------------- */
  let onResize = null;
  addEventListener("resize", () => onResize && onResize());
  async function route() {
    const [path, qs] = (location.hash.slice(1) || "/today").split("?");
    const q = new URLSearchParams(qs || "");
    const parts = path.split("/").filter(Boolean);
    view.scrollTop = 0; window.scrollTo(0, 0); onResize = null;
    try {
      if (parts[0] === "orders" && parts[1]) return await orderView(parts[1]);
      if (parts[0] === "orders") return await ordersView(q);
      if (parts[0] === "abandoned") return await abandonedView();
      if (parts[0] === "new") return newView();
      if (parts[0] === "deed" && parts[1]) return await deedView(parts[1], q.get("proof") === "1");
      return await todayView();
    } catch (err) { failed(err, route); }
  }
  addEventListener("hashchange", route);

  /* ---------------- Today ---------------- */
  async function todayView() {
    setNav("today", "Today");
    loading("Today");
    const s = await api("GET", "/admin/api/summary");
    const st = s.stages, keys = ["paid", "proof_sent", "approved", "printed"];
    const inLine = keys.reduce((n, k) => n + st[k].count, 0);
    const nextday = keys.reduce((n, k) => n + st[k].nextday, 0);
    const parts = keys.filter((k) => st[k].count).map((k) => `${st[k].count} ${STATUS[k].toLowerCase()}`);
    const finding = inLine
      ? `${inLine} order${inLine > 1 ? "s" : ""} being made: ${listJoin(parts)}.${nextday ? ` ${nextday} ${nextday > 1 ? "are" : "is"} next day${st.printed.nextday ? `, and <strong>${st.printed.nextday} ${st.printed.nextday > 1 ? "are" : "is"} ready to post today</strong>` : ""}.` : ""}`
      : "Nothing is waiting to be made.";
    navCount(s.abandonedOpen);

    const days = s.days;
    const sum = (k, from, to) => days.slice(from, to).reduce((n, d) => n + d[k], 0);
    const kpis = [
      { key: "orders", label: "Orders, last 30 days", value: int(sum("orders", 0, 30)), fmt: (v) => int(v), money: false },
      { key: "takings", label: "Takings, last 30 days", value: moneyWhole(sum("takings", 0, 30)), fmt: (v) => moneyWhole(v), money: true },
      { key: "abandoned", label: "Not finished, last 30 days", value: int(sum("abandoned", 0, 30)), fmt: (v) => int(v), money: false },
    ];
    const cmpRows = kpis.map((k) => {
      const a = sum(k.key, 23, 30), b = sum(k.key, 16, 23), d = a - b;
      const sign = d > 0 ? "+" : d < 0 ? "\u2212" : "";
      return `<tr><td>${esc(k.label.split(",")[0])}</td><td>${k.fmt(a)}</td><td>${k.fmt(b)}</td><td class="chg">${d === 0 ? "No change" : sign + k.fmt(Math.abs(d))}</td></tr>`;
    }).join("");

    view.innerHTML = `
      <div class="title-row">
        <div><h1>Today</h1><p class="lead">${finding}</p></div>
        <div class="actions"><a class="btn btn-primary" href="#/new">New deed poll</a></div>
      </div>
      <section class="card" aria-labelledby="line-h">
        <h2 class="sr" id="line-h">Orders being made, by stage</h2>
        <div class="line">${keys.map((k, i) => stageCol(k, st[k], i)).join("")}</div>
      </section>
      <div class="grid-2">
        <section class="card" aria-labelledby="trend-h">
          <h2 class="sr" id="trend-h">The last 30 days</h2>
          <div class="kpi-tabs" role="tablist">${kpis.map((k, i) => `<button class="kpi-tab" role="tab" type="button" aria-selected="${i === 0}" data-k="${k.key}"><span class="k-label">${esc(k.label)}</span><span class="k-value">${k.value}</span></button>`).join("")}</div>
          <div class="chart" id="chart"></div>
          <table class="compare"><thead><tr><th>Week on week</th><th>Last 7 days</th><th>7 days before</th><th>Change</th></tr></thead><tbody>${cmpRows}</tbody></table>
        </section>
        <section class="card" aria-labelledby="ab-h">
          <div class="card-head"><h2 id="ab-h">Not finished</h2><a href="#/abandoned">View all ${int(s.abandonedCount)}</a></div>
          <div class="card-body">
            <p class="mini-summary">${s.abandonedOpen ? `${int(s.abandonedOpen)} not contacted yet. ` : ""}${moneyWhole(s.abandonedValue)} of orders left before paying, kept for 30 days.</p>
            ${s.abandoned.length ? `<ul class="mini-list">${s.abandoned.map((c) => `<li>
                <span><span class="cell-main">${esc(c.new_name || c.email)}</span><span class="cell-sub">${esc(c.email)}</span></span>
                <span class="num">${money(c.total_pence)}<span class="cell-sub">${c.contacted_at ? "Contacted" : `<a href="${mailtoCart(c)}">Email</a>`}</span></span>
              </li>`).join("")}</ul>` : `<p class="empty">Nobody has left an order unfinished in the last 30 days.</p>`}
          </div>
        </section>
      </div>`;

    const labels = days.map((d) => new Date(d.date + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short" }));
    const draw = (key) => {
      const k = kpis.find((x) => x.key === key);
      const el = $("#chart"); el.innerHTML = "";
      window.Charts.line(el, {
        labels, series: [{ name: k.label, values: days.map((d) => (k.money ? d[key] : d[key])) }],
        format: k.money ? (v) => moneyWhole(v) : (v) => int(v), height: el.clientHeight - 16, xAt: [0, 7, 14, 21, 29],
      });
    };
    draw("orders");
    $$(".kpi-tab").forEach((b) => b.addEventListener("click", () => {
      $$(".kpi-tab").forEach((x) => x.setAttribute("aria-selected", String(x === b)));
      draw(b.dataset.k);
    }));
  }
  function stageCol(key, stg, i) {
    const shown = stg.orders.map((o) => `<li><a href="#/orders/${esc(o.ref)}"><span class="o-name"><span>${esc(o.new_name)}</span>${o.delivery === "nextday" ? `<span class="pill pill-urgent">Next day</span>` : ""}</span><span class="o-meta">${esc(o.ref)} · ${esc(PLANS[o.plan]?.name)} · ${key === "paid" ? `paid ${ago(o.paid_at || o.created_at)} ago` : `waiting ${ago(o.updated_at)}`}</span></a></li>`).join("");
    const subline = stg.nextday ? `<span class="urgent">${stg.nextday} next day</span>` : stg.count ? "None next day" : "";
    return `<div class="stage">
      <div class="stage-head"><p class="stage-name">${esc(stg.name)}</p><span class="stage-step">Step ${i + 1} of 4</span></div>
      <p class="stage-count num${stg.count ? "" : " zero"}">${int(stg.count)}</p>
      <p class="stage-sub">${subline}</p>
      ${stg.count ? `<ol>${shown}</ol>` : `<p class="stage-empty">Nothing ${key === "paid" ? "to proof" : key === "proof_sent" ? "waiting" : key === "approved" ? "to print" : "to post"}.</p>`}
      ${stg.count > stg.orders.length ? `<a class="stage-more" href="#/orders?tab=${key}">View all ${int(stg.count)}</a>` : ""}
    </div>`;
  }
  const listJoin = (a) => (a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} and ${a.at(-1)}`);
  function navCount(n) { const el = $("#navAbandoned"); el.hidden = !n; el.textContent = n || ""; }

  function mailtoCart(c) {
    const name = first(c.who === "child" ? c.parent_name : c.new_name) || "there";
    const subject = "Your deed poll with Simply Deed Poll";
    const body = `Hello ${name},\n\nYou started a deed poll with us${c.new_name ? ` to change ${c.who === "child" ? "your child's" : "your"} name to ${c.new_name}` : ""}, but the order wasn't finished. It only takes a couple of minutes to complete: https://simplydeedpoll.co.uk/#order\n\nIf something stopped you, or you have a question, just reply to this email and we'll help.\n\nSimply Deed Poll\n\nIf you'd rather we didn't email you about this order, reply and let us know.`;
    return `mailto:${encodeURIComponent(c.email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  }

  /* ---------------- Orders ---------------- */
  async function ordersView(q) {
    setNav("orders", "Orders");
    const tab = q.get("tab") || "all", search = q.get("q") || "", offset = Number(q.get("offset")) || 0;
    $("#searchInput").value = search;
    loading("Orders");
    const data = await api("GET", `/admin/api/orders?tab=${encodeURIComponent(tab)}&q=${encodeURIComponent(search)}&offset=${offset}`);
    const link = (t, extra = {}) => { const p = new URLSearchParams({ tab: t, ...(search ? { q: search } : {}), ...extra }); return `#/orders?${p}`; };
    const end = Math.min(data.total, offset + data.orders.length);
    view.innerHTML = `
      <div class="title-row">
        <div><h1>Orders</h1><p class="lead"><span class="muted">${search ? `Matching “${esc(search)}”: ` : ""}${int(data.counts.all)} order${data.counts.all === 1 ? "" : "s"}${search ? "" : " in total"}.</span></p></div>
        <div class="actions"><a class="btn btn-primary" href="#/new">New deed poll</a></div>
      </div>
      <nav class="tabs" aria-label="Order stages">${TAB_LIST.map(([k, l]) => `<a href="${link(k)}"${k === data.tab ? ' aria-current="true"' : ""}>${esc(l)}<span class="count">${int(data.counts[k])}</span></a>`).join("")}</nav>
      <form class="toolbar" id="listSearch" role="search">
        <label class="sr" for="ls">Search these orders</label>
        <input class="search-local" id="ls" type="search" placeholder="Name, order number, email or postcode" value="${esc(search)}">
        <span class="total">${data.total ? `${int(offset + 1)}–${int(end)} of ${int(data.total)}` : ""}</span>
      </form>
      ${data.orders.length ? `<table class="table">
        <thead><tr><th class="col-id">Order</th><th>Name</th><th class="col-pack">Package</th><th class="col-money num">Total</th><th class="col-status">Stage</th></tr></thead>
        <tbody>${data.orders.map((o) => `<tr class="row" data-ref="${esc(o.ref)}">
          <td class="hide-phone"><span class="cell-main num">${esc(o.ref)}</span><span class="cell-sub">${esc(when(o.created_at))}</span></td>
          <td><a class="cell-main" href="#/orders/${esc(o.ref)}">${esc(o.new_name)}</a><span class="cell-sub">${o.who === "child" ? "Child, " : ""}formerly ${esc(o.old_name)}<span class="phone-only"> · ${esc(o.ref)}</span></span></td>
          <td class="hide-phone"><span class="cell-main" style="font-weight:400">${esc(PLANS[o.plan]?.name)}</span><span class="cell-sub">${o.delivery === "nextday" ? "Next day" : "2nd class"}</span></td>
          <td class="num"><span class="num">${money(o.total_pence)}</span></td>
          <td class="status-cell"><span style="display:inline-flex;gap:6px;flex-wrap:wrap;justify-content:flex-end">${statusPill(o.status)}${nextDayPill(o)}</span></td>
        </tr>`).join("")}</tbody></table>
        ${data.total > end || offset > 0 ? `<p class="more">${offset > 0 ? `<a class="btn btn-small" href="${link(data.tab, { offset: Math.max(0, offset - 50) })}">Newer</a>` : ""}${data.total > end ? `<a class="btn btn-small" href="${link(data.tab, { offset: offset + 50 })}">Older</a>` : ""}</p>` : ""}`
      : `<p class="empty">${search ? `No orders match “${esc(search)}”.` : "No orders at this stage."}</p>`}`;
    $("#listSearch").addEventListener("submit", (e) => { e.preventDefault(); const v = $("#ls").value.trim(); location.hash = `#/orders?${new URLSearchParams({ tab: data.tab, ...(v ? { q: v } : {}) })}`; });
    $$("tr.row").forEach((tr) => tr.addEventListener("click", (e) => { if (!e.target.closest("a")) location.hash = `#/orders/${tr.dataset.ref}`; }));
  }

  /* ---------------- One order ---------------- */
  async function orderView(ref) {
    setNav("orders", ref);
    loading(ref);
    const o = await api("GET", `/admin/api/orders/${encodeURIComponent(ref)}`);
    renderOrder(o);
  }
  function renderOrder(o, flash) {
    const idx = FLOW.indexOf(o.status);
    const nxt = NEXT[o.status];
    const address = [o.addr1, o.town, o.postcode].filter(Boolean).join(", ");
    const mailProof = `mailto:${encodeURIComponent(o.email)}?subject=${encodeURIComponent(`Your deed poll proof, order ${o.ref}`)}&body=${encodeURIComponent(`Hello ${first(o.who === "child" ? o.parent_name : o.new_name)},\n\nThank you for your order. Your deed poll proof is attached. Please check every name and your address carefully, then reply to say it's right, or tell us what to change. We'll print and post it as soon as you approve it.\n\nSimply Deed Poll`)}`;
    view.innerHTML = `
      <a class="crumb" href="#/orders">Orders</a>
      <section class="card obj">
        <div class="obj-cover" aria-hidden="true"><i></i><i></i><svg viewBox="0 0 40 40"><use href="#seal"/></svg></div>
        <div class="obj-text">
          <h1>${esc(o.new_name)}</h1>
          <p class="obj-meta">${esc(o.ref)} · ${o.who === "child" ? `Child, made by ${esc(o.parent_name)} · ` : ""}formerly ${esc(o.old_name)} · ${esc(planLine(o))} · ${o.delivery === "nextday" ? "Next day" : "2nd class"} · ${money(o.total_pence)}</p>
        </div>
        <div class="actions">
          <a class="btn" href="#/deed/${esc(o.ref)}?proof=1">Proof</a>
          <a class="btn btn-primary" href="#/deed/${esc(o.ref)}">Print deed poll</a>
        </div>
      </section>

      <ol class="steps" aria-label="Progress">${FLOW.map((s, i) => `<li class="${o.status === s ? "now" : idx > i ? "done" : ""}">${esc(STATUS[s])}</li>`).join("")}</ol>
      <div class="next">
        <p>${o.status === "posted" ? `Posted ${esc(when(o.posted_at))}${o.tracking ? `, tracking ${esc(o.tracking)}` : ""}.` : o.status === "cancelled" || o.status === "refunded" ? `This order is ${STATUS[o.status].toLowerCase()}.` : esc(nxt.say)}${flash ? ` <span class="saved">${esc(flash)}</span>` : ""}</p>
        <div class="actions">
          ${o.status === "paid" ? `<a class="btn" href="${mailProof}">Email the proof</a>` : ""}
          ${nxt ? `<button class="btn btn-primary" type="button" data-status="${nxt.to}">${esc(nxt.label)}</button>` : ""}
          <label class="sr" for="statusSel">Change stage</label>
          <select id="statusSel" class="btn">${Object.entries(STATUS).map(([k, l]) => `<option value="${k}"${k === o.status ? " selected" : ""}>${esc(l)}</option>`).join("")}</select>
        </div>
      </div>

      <div class="grid-6">
        <section class="card span-3"><div class="card-head"><h2>Details on the deed</h2><button class="text-btn" type="button" id="editBtn">Edit</button></div>
          <div class="card-body" id="detailsBody">${detailsKV(o)}</div></section>
        <section class="card span-3"><div class="card-head"><h2>Customer and delivery</h2></div>
          <div class="card-body">
            <dl class="kv"><dt>Email</dt><dd><a href="mailto:${esc(o.email)}">${esc(o.email || "—")}</a></dd>
              <dt>Post to</dt><dd>${esc(address)}</dd>
              <dt>Delivery</dt><dd>${o.delivery === "nextday" ? "Next day, tracked" : "2nd class post"}${o.plan === "premium" ? " (included)" : ""}</dd>
              <dt>Paid</dt><dd>${o.paid_at ? esc(when(o.paid_at)) : "Not yet"}</dd>
              <dt>Came from</dt><dd>${o.source === "manual" ? "Made in the admin" : "The website"}</dd></dl>
            <form class="field" id="trackForm" style="margin-top:12px">
              <label for="tracking">Royal Mail tracking number</label>
              <div style="display:flex;gap:8px"><input id="tracking" value="${esc(o.tracking || "")}" placeholder="e.g. TT123456785GB" style="flex:1;min-width:0"><button class="btn" type="submit">Save</button></div>
            </form>
          </div></section>
        <section class="card span-4"><div class="card-head"><h2>History</h2></div>
          <div class="card-body"><ul class="events">${(o.events || []).map((e) => `<li><time>${esc(when(e.at))}</time><span>${esc(e.text)}</span></li>`).join("") || `<li><span class="muted">No history.</span></li>`}</ul></div></section>
        <section class="card span-2"><div class="card-head"><h2>Notes</h2></div>
          <form class="card-body field" id="notesForm"><label class="sr" for="notes">Notes</label><textarea id="notes" placeholder="Only you see these">${esc(o.notes || "")}</textarea><div class="form-actions" style="margin-top:8px"><button class="btn btn-small" type="submit">Save notes</button></div></form></section>
      </div>`;

    const save = async (body, msg) => { try { renderOrder(await api("PATCH", `/admin/api/orders/${o.ref}`, body), msg); } catch (err) { alert(err.message); } };
    $$("[data-status]").forEach((b) => b.addEventListener("click", () => save({ status: b.dataset.status }, "Saved.")));
    $("#statusSel").addEventListener("change", (e) => { if (e.target.value !== o.status && confirm(`Move this order to “${STATUS[e.target.value]}”?`)) save({ status: e.target.value }, "Saved."); else e.target.value = o.status; });
    $("#trackForm").addEventListener("submit", (e) => { e.preventDefault(); save({ tracking: $("#tracking").value.trim() }, "Tracking saved."); });
    $("#notesForm").addEventListener("submit", (e) => { e.preventDefault(); save({ notes: $("#notes").value }, "Notes saved."); });
    $("#editBtn").addEventListener("click", () => {
      const body = $("#detailsBody");
      body.innerHTML = `<form id="editForm">${detailFields(o)}<div class="form-actions"><button class="btn btn-primary" type="submit">Save changes</button><button class="text-btn" type="button" id="cancelEdit">Cancel</button></div></form>`;
      wireWho(body);
      $("#cancelEdit").addEventListener("click", () => renderOrder(o));
      $("#editForm").addEventListener("submit", async (e) => {
        e.preventDefault();
        try { renderOrder(await api("PATCH", `/admin/api/orders/${o.ref}`, { details: readDetails($("#editForm")) }), "Details saved."); }
        catch (err) { showFieldErrors($("#editForm"), err); }
      });
    });
  }
  function detailsKV(o) {
    return `<dl class="kv">
      ${o.who === "child" ? `<dt>Parent signing</dt><dd>${esc(o.parent_name)}</dd>` : ""}
      <dt>New name</dt><dd>${esc(o.new_name)}</dd>
      <dt>Former name</dt><dd>${esc(o.old_name)}</dd>
      <dt>Address on deed</dt><dd>${esc([o.addr1, o.town, o.postcode].join(", "))}</dd>
      <dt>British citizen</dt><dd>${o.british ? "Yes" : "No"}</dd>
      <dt>Package</dt><dd>${esc(planLine(o))}</dd>
      <dt>Order number</dt><dd>${esc(o.ref)}</dd></dl>`;
  }

  /* ---------------- shared form pieces ---------------- */
  function detailFields(o = {}) {
    const v = (k) => esc(o[k] ?? "");
    return `<div class="form-grid">
      <div class="field wide"><span class="label">Who is changing their name?</span><div class="choices">
        <label class="choice"><input type="radio" name="who" value="self"${o.who !== "child" ? " checked" : ""}> An adult</label>
        <label class="choice"><input type="radio" name="who" value="child"${o.who === "child" ? " checked" : ""}> A child under 16</label></div></div>
      <div class="field wide" data-child${o.who === "child" ? "" : " hidden"}><label for="f-parent">Parent signing the deed</label><input id="f-parent" name="parentName" value="${v("parent_name")}" autocomplete="off"><p class="err" data-err="parentName" hidden>Enter the parent's first name and surname.</p></div>
      <div class="field"><label for="f-old">Current name</label><input id="f-old" name="oldName" value="${v("old_name")}" autocomplete="off" required><p class="err" data-err="oldName" hidden>Enter at least a first name and a surname.</p></div>
      <div class="field"><label for="f-new">New name</label><input id="f-new" name="newName" value="${v("new_name")}" autocomplete="off" required><p class="err" data-err="newName" hidden>Enter at least a first name and a surname.</p></div>
      <div class="field wide"><label for="f-addr">Address</label><input id="f-addr" name="addr1" value="${v("addr1")}" autocomplete="off" required><p class="err" data-err="addr1" hidden>Enter the first line of the address.</p></div>
      <div class="field"><label for="f-town">Town or city</label><input id="f-town" name="town" value="${v("town")}" autocomplete="off" required><p class="err" data-err="town" hidden>Enter the town.</p></div>
      <div class="field"><label for="f-pc">Postcode</label><input id="f-pc" name="postcode" value="${v("postcode")}" autocomplete="off" required maxlength="8"><p class="err" data-err="postcode" hidden>Enter a UK postcode.</p><p class="err" data-err="scotland" hidden>We can't make deed polls for addresses in Scotland.</p></div>
      <div class="field"><span class="label">British citizen?</span><div class="choices">
        <label class="choice"><input type="radio" name="british" value="yes"${o.british === false ? "" : " checked"}> Yes</label>
        <label class="choice"><input type="radio" name="british" value="no"${o.british === false ? " checked" : ""}> No</label></div></div>
      <div class="field"><label for="f-email">Customer's email</label><input id="f-email" name="email" type="email" value="${v("email")}" autocomplete="off" required><p class="err" data-err="email" hidden>Enter a valid email address.</p></div>
    </div>`;
  }
  function wireWho(root) {
    root.addEventListener("change", (e) => { if (e.target.name === "who") $("[data-child]", root).hidden = e.target.value !== "child"; });
  }
  function readDetails(form) {
    const f = (n) => (form.elements[n]?.value || "").trim();
    return { who: f("who"), parentName: f("parentName"), oldName: f("oldName"), newName: f("newName"), address: { line1: f("addr1"), town: f("town"), postcode: f("postcode") }, britishCitizen: f("british") !== "no", email: f("email") };
  }
  function showFieldErrors(form, err) {
    $$("[data-err]", form).forEach((p) => (p.hidden = true));
    $$(".field.bad", form).forEach((f) => f.classList.remove("bad"));
    const fields = err.data?.fields || [];
    if (!fields.length) { alert(err.message); return; }
    fields.forEach((k) => { const p = $(`[data-err="${k}"]`, form); if (p) { p.hidden = false; p.closest(".field").classList.add("bad"); } });
    $(".field.bad input", form)?.focus();
  }
  // Checks in the browser too, so mistakes show before saving. The server checks again.
  const NAME_RE = /^[\p{L}][\p{L}' -]*[\p{L}]$/u;
  function localErrors(d) {
    const e = [];
    const okName = (v) => NAME_RE.test(v) && v.split(" ").filter(Boolean).length >= 2;
    if (d.who === "child" && !okName(d.parentName)) e.push("parentName");
    if (!okName(d.oldName)) e.push("oldName");
    if (!okName(d.newName)) e.push("newName");
    if (d.address.line1.length < 2) e.push("addr1");
    if (d.address.town.length < 2) e.push("town");
    const pc = d.address.postcode;
    if (/^(AB|DD|DG|EH|FK|G|HS|IV|KA|KW|KY|ML|PA|PH|TD|ZE)\d/i.test(pc) && !/^TD(12|15)\s*\d[A-Z]{2}$/i.test(pc)) e.push("scotland");
    else if (!/^[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}$/i.test(pc)) e.push("postcode");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(d.email)) e.push("email");
    return e;
  }

  /* ---------------- New deed poll ---------------- */
  function newView() {
    setNav("new", "New deed poll");
    view.innerHTML = `
      <div class="title-row"><div><h1>New deed poll</h1><p class="lead">For an order taken by phone or email. Save it, then print the deed from the order.</p></div></div>
      <div class="new-layout">
        <form id="newForm" novalidate>
          <fieldset><legend>Names and address</legend>${detailFields({ who: "self" })}</fieldset>
          <fieldset><legend>Package</legend>
            <div class="choices">${Object.entries(PLANS).map(([k, p]) => `<label class="choice"><input type="radio" name="plan" value="${k}"${k === "complete" ? " checked" : ""}> ${p.name} <small>${p.originals} original${p.originals > 1 ? "s" : ""}, ${money(p.pence)}</small></label>`).join("")}</div>
          </fieldset>
          <fieldset data-delivery><legend>Delivery</legend>
            <div class="choices"><label class="choice"><input type="radio" name="delivery" value="second" checked> 2nd class <small>£2.99</small></label><label class="choice"><input type="radio" name="delivery" value="nextday"> Next day <small>£10.00</small></label></div>
          </fieldset>
          <fieldset><legend>Payment</legend>
            <div class="choices"><label class="choice"><input type="radio" name="status" value="paid" checked> Paid by phone or bank transfer</label><label class="choice"><input type="radio" name="status" value="awaiting_payment"> Not paid yet</label></div>
          </fieldset>
          <div class="form-actions"><button class="btn btn-primary" type="submit" id="newSave">Save order, total ${money(3900 + 299)}</button></div>
        </form>
        <section class="card preview-wrap" aria-labelledby="pv-h">
          <div class="card-head"><h2 id="pv-h">Preview</h2><span class="cell-sub">Updates as you type</span></div>
          <div class="card-body"><div class="preview-scale" id="preview"></div></div>
        </section>
      </div>`;
    const form = $("#newForm");
    wireWho(form);
    const totalNow = () => { const plan = form.elements.plan.value, d = form.elements.delivery.value; return PLANS[plan].pence + (plan === "premium" ? 0 : d === "nextday" ? 1000 : 299); };
    const refresh = () => {
      const d = readDetails(form);
      $("[data-delivery]", form).hidden = form.elements.plan.value === "premium";
      $("#newSave").textContent = `Save order, total ${money(totalNow())}`;
      const o = { who: d.who, parent_name: d.parentName || "Parent's name", old_name: d.oldName || "Current name", new_name: d.newName || "New name", addr1: d.address.line1 || "Address", town: d.address.town, postcode: d.address.postcode.toUpperCase(), british: d.britishCitizen, ref: "(new)" };
      const box = $("#preview");
      box.innerHTML = window.Deed.render(o, { proof: true });
      fitPaper(box, $(".dp", box));
    };
    form.addEventListener("input", refresh);
    form.addEventListener("change", refresh);
    onResize = refresh;
    refresh();
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const d = readDetails(form);
      const errs = localErrors(d);
      if (errs.length) return showFieldErrors(form, { data: { fields: errs } });
      const btn = $("#newSave"); btn.disabled = true;
      try {
        const o = await api("POST", "/admin/api/orders", { ...d, plan: form.elements.plan.value, delivery: form.elements.delivery.value, status: form.elements.status.value });
        location.hash = `#/orders/${o.ref}`;
      } catch (err) { btn.disabled = false; showFieldErrors(form, err); }
    });
  }

  /* ---------------- The deed poll ---------------- */
  function fitPaper(wrap, paper) {
    if (!paper) return;
    paper.style.zoom = "";
    const scale = Math.min(1, (wrap.clientWidth - 2) / paper.offsetWidth);
    paper.style.zoom = String(scale);
  }
  async function deedView(ref, proof) {
    setNav("orders", proof ? "Proof" : "Deed poll");
    loading(proof ? "Proof" : "Deed poll");
    const o = await api("GET", `/admin/api/orders/${encodeURIComponent(ref)}`);
    const n = PLANS[o.plan]?.originals || 1;
    view.innerHTML = `
      <a class="crumb" href="#/orders/${esc(o.ref)}">${esc(o.ref)}, ${esc(o.new_name)}</a>
      <div class="deed-tools">
        <div><h1 style="margin:0;font-size:var(--fs-title)">${proof ? "Proof" : "Deed poll"}</h1>
        <p>${proof ? "Marked PROOF. Choose Print, then Save as PDF, and attach it to the proof email." : `Print ${n} cop${n > 1 ? "ies" : "y"} on deed paper for the ${esc(PLANS[o.plan]?.name)} package. Each copy is an original once it's signed.`}</p></div>
        <div class="actions">
          <a class="btn" href="#/deed/${esc(o.ref)}${proof ? "" : "?proof=1"}">${proof ? "Without PROOF" : "As a proof"}</a>
          <button class="btn btn-primary" type="button" id="printBtn">${proof ? "Print or save as PDF" : "Print"}</button>
        </div>
      </div>
      <div class="paper-wrap" id="paperWrap">${window.Deed.render(o, { proof })}</div>`;
    const fit = () => fitPaper($("#paperWrap"), $(".dp"));
    fit(); onResize = fit;
    $("#printBtn").addEventListener("click", () => {
      document.title = `${o.ref} ${o.new_name}${proof ? " proof" : ""}`;
      window.print();
    });
  }

  /* ---------------- Not finished ---------------- */
  async function abandonedView() {
    setNav("abandoned", "Not finished");
    loading("Not finished");
    const { carts } = await api("GET", "/admin/api/carts");
    const open = carts.filter((c) => !c.contacted_at).length;
    navCount(open);
    const value = carts.reduce((n, c) => n + c.total_pence, 0);
    view.innerHTML = `
      <div class="title-row"><div><h1>Not finished</h1>
        <p class="lead">${carts.length ? `${int(carts.length)} people gave their email but didn't pay, worth ${money(value)}. ${int(open)} haven't been contacted.` : "Nobody has left an order unfinished."} <span class="muted">Each is kept for 30 days, then deleted.</span></p></div></div>
      ${carts.length ? `<table class="table">
        <thead><tr><th>Name</th><th class="col-pack">Left at</th><th class="col-money num">Value</th><th class="col-status">Followed up</th><th class="col-act"><span class="sr">Actions</span></th></tr></thead>
        <tbody>${carts.map((c) => `<tr data-id="${esc(c.id)}">
          <td><span class="cell-main">${esc(c.new_name || "No name given")}</span><span class="cell-sub">${esc(c.email)}${c.old_name ? ` · formerly ${esc(c.old_name)}` : ""}</span></td>
          <td class="hide-phone"><span class="cell-main" style="font-weight:400">${c.step === "payment" ? "Payment" : "Choosing a package"}</span><span class="cell-sub">${esc(when(c.updated_at))}</span></td>
          <td class="num"><span class="num">${money(c.total_pence)}</span><span class="cell-sub">${esc(c.plan_name || "")}</span></td>
          <td class="status-cell">${c.contacted_at ? `<span class="pill">Emailed ${esc(when(c.contacted_at).replace(/ \d\d:\d\d$/, ""))}</span>` : `<span class="pill pill-quiet">Not yet</span>`}</td>
          <td class="act-cell"><span style="display:inline-flex;gap:14px;white-space:nowrap">
            <a class="text-btn" href="${mailtoCart(c)}" data-mail>Email</a>
            <button class="text-btn" type="button" data-contacted="${c.contacted_at ? "0" : "1"}">${c.contacted_at ? "Undo" : "Mark emailed"}</button>
            <button class="text-btn" type="button" data-delete style="color:var(--muted)">Delete</button></span></td>
        </tr>`).join("")}</tbody></table>` : `<p class="empty">When someone enters their email on the order form and leaves before paying, they appear here.</p>`}`;
    $$("tr[data-id]").forEach((tr) => {
      const id = tr.dataset.id;
      $("[data-mail]", tr).addEventListener("click", () => setTimeout(() => api("PATCH", `/admin/api/carts/${id}`, { contacted: true }).then(abandonedView), 400));
      $("[data-contacted]", tr).addEventListener("click", (e) => api("PATCH", `/admin/api/carts/${id}`, { contacted: e.target.dataset.contacted === "1" }).then(abandonedView));
      $("[data-delete]", tr).addEventListener("click", () => { if (confirm("Delete this person's details now?")) api("DELETE", `/admin/api/carts/${id}`).then(abandonedView); });
    });
  }

  /* ---------------- start ---------------- */
  (async () => {
    try {
      const res = await fetch("/admin/api/session", { credentials: "same-origin" });
      const type = res.headers.get("content-type") || "";
      if (!type.includes("application/json")) throw new Error("no server");
      if (res.status === 401) return showLogin();
      const d = await res.json();
      if (!res.ok || d.ok !== true) throw new Error("no server");
      showApp();
    } catch {
      DEMO = true; // opened without the server: run on sample data
      $("#demoNote").hidden = false;
      showApp();
    }
  })();
})();
