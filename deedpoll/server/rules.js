// Prices, names and postcodes: the server's own copy of the rules the order form uses.
// The server never trusts a total sent by the browser; it works it out again from these.
"use strict";

const PLANS = {
  essential: { name: "Essential", originals: 1, pence: 1500 },
  complete: { name: "Complete", originals: 5, pence: 3900 },
  premium: { name: "Premium", originals: 10, pence: 5900 },
};
const DELIVERY = {
  second: { name: "2nd class post", pence: 299 },
  nextday: { name: "Next-day delivery", pence: 1000 },
};

function price(plan, delivery) {
  const p = PLANS[plan];
  if (!p) return null;
  const d = plan === "premium" ? "nextday" : delivery === "nextday" ? "nextday" : "second";
  const postage = plan === "premium" ? 0 : DELIVERY[d].pence;
  return { plan: p, delivery: d, postagePence: postage, totalPence: p.pence + postage };
}

const NAME_RE = /^[\p{L}][\p{L}' -]*[\p{L}]$/u;
const POSTCODE_RE = /^[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}$/i;
const SCOTLAND_RE = /^(AB|DD|DG|EH|FK|G|HS|IV|KA|KW|KY|ML|PA|PH|TD|ZE)\d/i;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const clean = (v, max = 120) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const validName = (v) => NAME_RE.test(v) && v.split(" ").filter(Boolean).length >= 2;
const isScottish = (pc) => SCOTLAND_RE.test(pc) && !/^TD(12|15)\s*\d[A-Z]{2}$/i.test(pc);
const validPostcode = (pc) => POSTCODE_RE.test(pc) && !isScottish(pc);
const normPostcode = (pc) => {
  const p = clean(pc, 10).toUpperCase().replace(/\s+/g, "");
  return p.length > 3 ? `${p.slice(0, -3)} ${p.slice(-3)}` : p;
};

// Pull the order fields out of a request body. `strict` checks every field (checkout);
// otherwise only what is present is kept (a part-finished order).
function readOrder(body, strict) {
  const who = body.who === "child" ? "child" : "self";
  const o = {
    who,
    parent_name: who === "child" ? clean(body.parentName) : "",
    old_name: clean(body.oldName),
    new_name: clean(body.newName),
    addr1: clean(body.address?.line1),
    town: clean(body.address?.town, 60),
    postcode: normPostcode(body.address?.postcode),
    british: body.britishCitizen === false ? 0 : 1,
    email: clean(body.email, 160).toLowerCase(),
    plan: PLANS[body.plan] ? body.plan : "complete",
    delivery: body.delivery === "nextday" ? "nextday" : "second",
  };
  const p = price(o.plan, o.delivery);
  o.delivery = p.delivery;
  o.total_pence = p.totalPence;
  const errors = [];
  if (strict || o.old_name) if (!validName(o.old_name)) errors.push("oldName");
  if (strict || o.new_name) if (!validName(o.new_name)) errors.push("newName");
  if (who === "child" && (strict || o.parent_name)) if (!validName(o.parent_name)) errors.push("parentName");
  if (strict && o.addr1.length < 2) errors.push("addr1");
  if (strict && o.town.length < 2) errors.push("town");
  if (strict || o.postcode) {
    if (isScottish(o.postcode)) errors.push("scotland");
    else if (!POSTCODE_RE.test(o.postcode)) errors.push("postcode");
  }
  if (strict || o.email) if (!EMAIL_RE.test(o.email)) errors.push("email");
  return { order: o, errors };
}

module.exports = { PLANS, DELIVERY, price, readOrder, clean, validName, validPostcode, isScottish, normPostcode, EMAIL_RE };
