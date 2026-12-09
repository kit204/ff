/* Simply Deed Poll — order flow, live deed preview, motion */
(() => {
  "use strict";
  document.documentElement.classList.add("js");

  // Where orders go. The server (server/server.js) fills in <meta name="sdp-api"> with "/api" when it
  // serves this page; opened any other way (a static preview), the form works but saves nothing.
  const API = document.querySelector('meta[name="sdp-api"]')?.content || window.DPB_API || "";
  // One id per visit, so a part-finished order is updated rather than saved twice.
  let cartId = null;
  try { cartId = sessionStorage.getItem("sdpCart"); } catch {}
  if (!cartId) {
    cartId = (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`).replace(/[^\w-]/g, "");
    try { sessionStorage.setItem("sdpCart", cartId); } catch {}
  }

  const PLANS = {
    essential: { name: "Essential", price: 15, originals: 1 },
    complete:  { name: "Complete",  price: 39, originals: 5 },
    premium:   { name: "Premium",   price: 59, originals: 10 },
  };

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const form = $("#orderForm");
  const heroName = $("#heroName");
  const heroWord = $("#heroWord");
  const newName = $("#newName");
  const oldName = $("#oldName");
  const deedBody = $("#deedBody");

  /* ---------------- helpers ---------------- */
  const clean = (s) => s.replace(/\s+/g, " ").trim();
  const esc = (s) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const NAME_RE = /^[A-Za-zÀ-ÖØ-öø-ÿ'’\- ]+$/;
  const validName = (s) => NAME_RE.test(s) && s.split(" ").filter((w) => w.replace(/[-'’]/g, "").length).length >= 2;
  const POSTCODE_RE = /^[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}$/i;
  // Scottish postcode areas (TD12 and TD15 are partly in England, so they are allowed).
  const SCOTLAND_RE = /^(AB|DD|DG|EH|FK|G|HS|IV|KA|KW|KY|ML|PA|PH|TD|ZE)\d/i;
  const money = (n) => "£" + n.toFixed(2);

  /* ---------------- hero: the giant word is the new name ---------------- */
  let swapTimer;
  function setHeroWord(v) {
    const text = clean(v) || "Your new name";
    if (heroWord.textContent === text) return fitHeroWord();
    heroWord.parentElement.classList.add("swap");
    clearTimeout(swapTimer);
    swapTimer = setTimeout(() => heroWord.parentElement.classList.remove("swap"), 120);
    heroWord.textContent = text;
    fitHeroWord();
  }
  // Shrink the giant name so the whole of it always fits on screen
  function fitHeroWord() {
    const box = heroWord.parentElement;
    box.style.fontSize = "";
    let size = parseFloat(getComputedStyle(box).fontSize);
    // shrink until no word overflows and the name takes at most two lines
    for (let i = 0; i < 40; i++) {
      const tooWide = box.scrollWidth > box.clientWidth + 1;
      const tooTall = heroWord.getClientRects().length > 2;
      if (!tooWide && !tooTall) break;
      size *= 0.93;
      if (size < 28) { size = 28; box.style.fontSize = size + "px"; break; }
      box.style.fontSize = size + "px";
    }
  }
  addEventListener("resize", fitHeroWord);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitHeroWord);
  fitHeroWord();
  heroName.addEventListener("input", () => {
    setHeroWord(heroName.value);
    newName.value = heroName.value;
    renderDeed("new");
  });
  $("#heroForm").addEventListener("submit", (e) => {
    e.preventDefault();
    newName.value = clean(heroName.value);
    renderDeed();
    goToOrder(heroName.value ? oldName : newName);
  });

  function goToOrder(focusEl) {
    showStep("names");
    $("#order").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    setTimeout(() => focusEl && focusEl.focus({ preventScroll: true }), 500);
  }

  /* ---------------- pricing buttons choose a plan ---------------- */
  document.addEventListener("click", (e) => {
    const a = e.target.closest("[data-choose]");
    if (!a) return;
    e.preventDefault();
    const radio = form.querySelector(`input[name="plan"][value="${a.dataset.choose}"]`);
    if (radio) radio.checked = true;
    updateTotal();
    goToOrder(newName.value ? oldName : newName);
  });

  /* ---------------- who: self or child ---------------- */
  function isChild() { return form.who.value === "child"; }
  function applyWho() {
    const child = isChild();
    $$(".child-only", form).forEach((el) => (el.hidden = !child));
    $$(".self-only", form).forEach((el) => (el.hidden = child));
    renderDeed();
  }
  $$('input[name="who"]').forEach((r) => r.addEventListener("change", applyWho));

  /* ---------------- live deed ---------------- */
  const v = (val, placeholder, key) =>
    `<span class="v${val ? "" : " empty"}" data-k="${key}">${val ? esc(val) : placeholder}</span>`;

  let lastChanged = null;
  function renderDeed(changed) {
    const n = clean(newName.value);
    const o = clean(oldName.value);
    const parent = clean($("#parentName").value);
    const addrParts = [clean($("#addr1").value), clean($("#town").value), clean($("#postcode").value).toUpperCase()].filter(Boolean);
    const addr = addrParts.join(", ");
    const british = form.british.value === "yes";

    const N = v(n, "your new name", "new");
    const O = v(o, "your current name", "old");
    const A = v(addr, "your address", "addr");

    // The preview shows the names, address and layout only; the legal wording stays redacted.
    const bars = (ws) => `<div class="redact" aria-hidden="true">${ws.map((w) => `<span style="width:${w}%"></span>`).join("")}</div>`;
    let html;
    if (isChild()) {
      const P = v(parent, "your name", "parent");
      html = `<p class="deed-lead">Made by ${P} of ${A}, on behalf of my child ${N}${british ? ", a British citizen," : ""} formerly known as ${O}.</p>`;
    } else {
      html = `<p class="deed-lead">I, ${N}, of ${A}${british ? ", a British citizen," : ""} formerly known as ${O}.</p>`;
    }
    html += bars([97, 92, 99, 64]) + bars([95, 100, 88, 97, 41]) + bars([93, 72]) +
      `<p class="redact-note">The full legal wording, as HM Passport Office and DVLA expect it, is printed on your deed.</p>`;
    deedBody.innerHTML = html;
    $$('.deed-sign [data-f="new"]').forEach((b) => (b.textContent = n));
    $$('.deed-sign [data-f="old"]').forEach((b) => (b.textContent = o));
    const sigOld = $('.deed-sign [data-f="old"]').closest(".sig-cap");
    const sigNew = $('.deed-sign [data-f="new"]').closest(".sig-cap");
    if (isChild()) {
      sigNew.firstChild.textContent = "Signed by the parent: ";
      $('.deed-sign [data-f="new"]').textContent = parent;
      sigOld.firstChild.textContent = "Second parent, if any, signs here";
      $('.deed-sign [data-f="old"]').textContent = "";
    } else {
      sigNew.firstChild.textContent = "Signed in the new name: ";
      sigOld.firstChild.textContent = "Signed in the former name: ";
    }

    if (changed) {
      $$(`.v[data-k="${changed}"]`, deedBody).forEach((el) => {
        el.classList.add("flash");
        setTimeout(() => el.classList.remove("flash"), 30);
      });
    }
  }

  const fieldKey = { newName: "new", oldName: "old", parentName: "parent", addr1: "addr", town: "addr", postcode: "addr" };
  form.addEventListener("input", (e) => {
    const k = fieldKey[e.target.id];
    if (e.target.id === "newName") { heroName.value = e.target.value; setHeroWord(e.target.value); }
    const f = e.target.closest(".field");
    if (f && f.classList.contains("invalid")) validateField(e.target);
    if (k || e.target.name === "british") renderDeed(k);
  });
  form.addEventListener("change", (e) => {
    if (e.target.name === "british") renderDeed();
    if (["plan", "postage"].includes(e.target.name)) { updateTotal(); if (current()?.dataset.step === "package") saveCartSoon(); }
  });

  /* ---------------- validation ---------------- */
  function check(input) {
    const val = clean(input.value);
    switch (input.id) {
      case "oldName": case "newName": return validName(val);
      case "parentName": return !isChild() || validName(val);
      case "addr1": case "town": return val.length >= 2;
      case "postcode": {
        const scottish = SCOTLAND_RE.test(val) && !/^TD(12|15)\s*\d[A-Z]{2}$/i.test(val);
        $("#postcodeError").textContent = scottish
          ? "Sorry, we can't make deed polls for addresses in Scotland. Scotland has its own process for changing a name."
          : "Please enter a UK postcode.";
        return POSTCODE_RE.test(val) && !scottish;
      }
      case "email": return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(val);
      default: return true;
    }
  }
  function validateField(input) {
    const ok = check(input);
    const f = input.closest(".field");
    f.classList.toggle("invalid", !ok);
    const err = $(".error", f);
    if (err) err.hidden = ok;
    input.setAttribute("aria-invalid", String(!ok));
    return ok;
  }
  function validateStep(step) {
    const inputs = $$("input[type=text], input[type=email]", step).filter((i) => !i.closest("[hidden]"));
    let first = null;
    inputs.forEach((i) => { if (!validateField(i) && !first) first = i; });
    if (first) first.focus();
    return !first;
  }

  /* ---------------- steps ---------------- */
  const ORDER = ["names", "details", "package"];
  function showStep(name) {
    $$(".step", form).forEach((s) => (s.hidden = s.dataset.step !== name));
    const idx = ORDER.indexOf(name);
    $$(".order-steps [data-stepname]").forEach((s) => {
      const i = ORDER.indexOf(s.dataset.stepname);
      s.classList.toggle("on", i === idx);
      s.classList.toggle("done-step", idx === -1 || i < idx);
    });
  }
  function current() { return $(".step:not([hidden])", form); }

  form.addEventListener("click", (e) => {
    if (e.target.closest("[data-next]")) {
      const step = current();
      if (!validateStep(step)) return;
      const next = ORDER[ORDER.indexOf(step.dataset.step) + 1];
      showStep(next);
      if (next === "package") saveCart();
      const firstInput = $("input:not([type=radio]):not([type=checkbox])", current()) || $("input", current());
      if (firstInput) firstInput.focus({ preventScroll: true });
      if (current().getBoundingClientRect().top < 0) $("#order").scrollIntoView({ behavior: "smooth" });
    }
    if (e.target.closest("[data-back]")) {
      const step = current();
      showStep(ORDER[ORDER.indexOf(step.dataset.step) - 1]);
    }
  });

  // Enter in a text field moves to the next step instead of submitting early
  form.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || e.target.tagName !== "INPUT" || e.target.type === "checkbox") return;
    const step = current();
    if (step.dataset.step !== "package") {
      e.preventDefault();
      $("[data-next]", step).click();
    }
  });

  /* ---------------- totals & upsells ---------------- */
  function order() {
    const plan = PLANS[form.plan.value];
    const extras = [];
    // Postage: Premium includes next-day delivery; otherwise 2nd class £2.99 or next day £10
    const premium = form.plan.value === "premium";
    const postage = premium
      ? { item: "Next-day delivery (included)", price: 0, method: "nextday" }
      : form.postage.value === "nextday"
        ? { item: "Next-day delivery", price: 10, method: "nextday" }
        : { item: "2nd class post", price: 2.99, method: "second" };
    extras.unshift({ item: postage.item, price: postage.price });
    extras.push({ item: "Free e-book: who to contact and how", price: 0 });
    const total = plan.price + extras.reduce((s, x) => s + x.price, 0);
    return { plan, extras, total, postage };
  }
  function updateTotal() {
    const premium = form.plan.value === "premium";
    $("#deliveryChoice").hidden = premium;
    $("#deliveryIncluded").hidden = !premium;
    const { total } = order();
    $("#total").textContent = money(total);
    $("#payBtn").textContent = `Continue to secure payment, ${money(total)}`;
  }

  /* ---------------- submit ---------------- */
  function payload() {
    const o = order();
    return {
      cartId,
      who: form.who.value,
      parentName: clean($("#parentName").value),
      oldName: clean(oldName.value),
      newName: clean(newName.value),
      address: { line1: clean($("#addr1").value), town: clean($("#town").value), postcode: clean($("#postcode").value).toUpperCase() },
      britishCitizen: form.british.value === "yes",
      email: clean($("#email").value),
      plan: form.plan.value,
      delivery: o.postage.method,
      totalPence: Math.round(o.total * 100),
    };
  }
  // Save what's been entered once we have an email, so an unfinished order can be followed up.
  function saveCart() {
    if (!API) return;
    fetch(`${API}/cart`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload()), keepalive: true }).catch(() => {});
  }
  let cartTimer;
  function saveCartSoon() { clearTimeout(cartTimer); cartTimer = setTimeout(saveCart, 800); }

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const o = order();
    const data = payload();
    const btn = $("#payBtn");
    let savedRef = "";
    if (API) {
      btn.disabled = true; btn.textContent = "Taking you to payment…";
      try {
        const res = await fetch(`${API}/checkout`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
        const out = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(out.error || "Checkout failed");
        if (out.url) { location.href = out.url; return; }
        savedRef = out.ref || "";
        try { sessionStorage.removeItem("sdpCart"); } catch {}
        btn.disabled = false; updateTotal();
      } catch (err) {
        btn.disabled = false; updateTotal();
        alert("Sorry, we couldn't open the payment page. Please try again, or email hello@simplydeedpoll.co.uk.");
        return;
      }
    }
    // No payment endpoint configured yet: show the summary.
    const lines = [`${o.plan.name} package, ${o.plan.originals} original${o.plan.originals > 1 ? "s" : ""}: ${money(o.plan.price)}`]
      .concat(o.extras.map((x) => `${x.item}: ${x.price ? money(x.price) : "free"}`));
    $("#doneSummary").innerHTML =
      `<strong>${esc(data.newName)}</strong>, formerly ${esc(data.oldName)}.<br>` +
      lines.map(esc).join("<br>") + `<br><strong>Total ${money(o.total)}</strong>`;
    $("#doneNote").textContent = savedRef
      ? `Your order number is ${savedRef}. Card payment isn't switched on yet, so we'll email you to arrange payment before we print.`
      : "Payment isn't connected on this preview yet, so no money has been taken.";
    showStep("done");
    $('[data-step="done"]').hidden = false;
    $('[data-step="done"]').focus();
  });

  // Back from Stripe after paying: show the thank-you step.
  const paidRef = new URLSearchParams(location.search).get("paid");
  if (paidRef && /^SDP-\d+$/.test(paidRef)) {
    try { sessionStorage.removeItem("sdpCart"); } catch {}
    $("#doneSummary").innerHTML = `Payment received. Your order number is <strong>${esc(paidRef)}</strong>.`;
    $("#doneNote").textContent = "We'll email you your free e-book now, and post your deed poll as soon as it's printed.";
    showStep("done");
    requestAnimationFrame(() => $("#order").scrollIntoView());
  }

  /* ---------------- pricing table → phone blocks ---------------- */
  (function buildMobilePlans() {
    const table = $(".plans");
    const rows = $$("tbody tr:not(.plans-cta)", table);
    const heads = $$("thead .plan-head", table);
    const wrap = document.createElement("div");
    wrap.className = "mobile-plans";
    heads.forEach((h, i) => {
      const rec = h.classList.contains("rec");
      const div = document.createElement("div");
      div.className = "mplan" + (rec ? " rec" : "");
      const dl = rows.map((r) => `<div><dt>${r.cells[0].textContent}</dt><dd>${r.cells[i + 1].textContent}</dd></div>`).join("");
      const btn = $$(".plans-cta a", table)[i];
      div.innerHTML =
        `<h3 class="mplan-head"><span>${$(".plan-name", h).textContent}</span><span>${$(".plan-price", h).textContent}</span></h3>` +
        (rec ? `<span class="mplan-tag">Enough for passport, licence and bank</span>` : "") +
        `<dl>${dl}</dl><a class="btn ${rec ? "btn-accent" : "btn-ink"}" href="#order" data-choose="${btn.dataset.choose}">${btn.textContent}</a>`;
      wrap.appendChild(div);
    });
    table.after(wrap);
  })();

  /* ---------------- entrances ---------------- */
  const groups = [
    ["#accepted", ".stepped span, .proof-intro, .accept-table"],
    ["#how", ".stair"],
    ["#pricing", ".plans, .mobile-plans, .why-five"],
    ["#order", ".order-head h2, .order-steps, .order-form, .deed-wrap"],
    ["#about", ".zigzag span, .split-foot, .reason"],
    ["#faq", "h2, details"],
    [".cta", "h2, .cta-foot"],
  ];
  if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        if (!en.isIntersecting) return;
        en.target.classList.add("in");
        io.unobserve(en.target);
      });
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.05 });
    groups.forEach(([sec, sel]) => {
      const root = $(sec);
      if (!root) return;
      $$(sel, root).forEach((el, i) => {
        el.classList.add("rise");
        el.style.setProperty("--i", Math.min(i, 8));
        io.observe(el);
      });
    });
    // safety: never leave content hidden
    setTimeout(() => $$(".rise:not(.in)").forEach((el) => {
      if (el.getBoundingClientRect().top < innerHeight) el.classList.add("in");
    }), 2500);
  }

  applyWho();
  updateTotal();
})();
