// Sample orders and part-finished orders, for trying the admin before real orders arrive.
// Used by `npm run seed` (into the database) and by the admin's demo mode (in the browser).
// Every name, address and email here is made up.
(function (root) {
  "use strict";
  function make(nowMs) {
    let seed = 20161209;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
    const pick = (a) => a[Math.floor(rnd() * a.length)];
    const first = ["Amelia", "Olivia", "Isla", "Ava", "Mia", "Grace", "Sophie", "Freya", "Ella", "Ruby", "Chloe", "Hannah", "Priya", "Aisha", "Zara", "Megan", "Rhian", "Siobhan", "Ciara", "Laura",
      "Oliver", "Jack", "Harry", "George", "Noah", "Leo", "Arthur", "James", "Thomas", "Daniel", "Rhys", "Owen", "Aidan", "Kieran", "Sam", "Alex", "Jordan", "Charlie", "Robin", "Jamie"];
    const middle = ["Rose", "Mae", "Louise", "Grace", "Anne", "James", "Edward", "Lee", "John", "Marie"];
    const last = ["Smith", "Jones", "Williams", "Taylor", "Brown", "Davies", "Evans", "Wilson", "Thomas", "Johnson", "Roberts", "Walker", "Wright", "Robinson", "Thompson", "Hughes", "Edwards", "Green",
      "Hall", "Wood", "Harris", "Lewis", "Clarke", "Patel", "Khan", "Begum", "Murphy", "O'Neill", "Kelly", "Price", "Morgan", "Griffiths", "Ahmed", "Mitchell", "Turner", "Parker", "Cooper", "Hill"];
    const places = [["Leeds", "LS6 2AB"], ["Manchester", "M20 4RT"], ["Bristol", "BS7 8HQ"], ["Cardiff", "CF24 3DN"], ["Swansea", "SA2 0FQ"], ["Belfast", "BT9 6GW"], ["Derry", "BT48 7JL"], ["Norwich", "NR2 3EP"],
      ["Sheffield", "S11 8YB"], ["Nottingham", "NG7 1AJ"], ["Leicester", "LE2 1SD"], ["Brighton", "BN1 6GE"], ["Exeter", "EX4 4QJ"], ["York", "YO10 3DD"], ["Newcastle upon Tyne", "NE2 4AZ"],
      ["Liverpool", "L17 7AR"], ["Birmingham", "B13 9RD"], ["London", "SE15 4QN"], ["London", "N16 7UX"], ["London", "E17 9HS"], ["Reading", "RG1 5PT"], ["Plymouth", "PL4 7DL"], ["Wrexham", "LL11 2RS"]];
    const streets = ["High Street", "Church Road", "Station Road", "Victoria Road", "Park Avenue", "Mill Lane", "Grove Road", "Kingsway", "Albert Street", "Queens Road", "Manor Way", "Orchard Close"];
    const plans = ["essential", "complete", "complete", "complete", "premium", "complete", "essential", "premium"];
    const prices = { essential: 1500, complete: 3900, premium: 5900 };
    const total = (plan, delivery) => prices[plan] + (plan === "premium" ? 0 : delivery === "nextday" ? 1000 : 299);

    function person() {
      const f = pick(first), l = pick(last), kind = rnd();
      let oldName, newName, who = "self", parent = "";
      if (kind < 0.45) { oldName = `${f} ${l}`; newName = `${f} ${pick(last)}`; }                    // marriage
      else if (kind < 0.6) { const m = pick(last); oldName = `${f} ${m}`; newName = `${f} ${pick(last)}-${m}`; } // double-barrelled
      else if (kind < 0.72) { oldName = `${f} ${pick(last)}`; newName = `${f} ${l}`; }               // back to a maiden name
      else if (kind < 0.84) { who = "child"; const c = pick(first); oldName = `${c} ${pick(last)}`; newName = `${c} ${l}`; parent = `${pick(first)} ${l}`; }
      else { oldName = `${pick(first)} ${l}`; newName = `${f} ${pick(middle)} ${l}`; }               // a first or middle name
      const [town, postcode] = pick(places);
      const addr1 = `${1 + Math.floor(rnd() * 140)} ${pick(streets)}`;
      const owner = (who === "child" ? parent : newName).split(" ");
      const email = `${owner[0].toLowerCase()}.${owner.at(-1).toLowerCase().replace(/[^a-z]/g, "")}${Math.floor(rnd() * 90 + 10)}@${pick(["gmail.com", "outlook.com", "hotmail.co.uk", "yahoo.co.uk", "icloud.com", "btinternet.com"])}`;
      return { who, parent_name: parent, old_name: oldName, new_name: newName, addr1, town, postcode, british: rnd() < 0.86, email };
    }

    const orders = [], carts = [];
    const H = 3600e3, D = 24 * H;
    // Orders over the last 30 days, oldest first. Most are posted; the newest are still being made.
    let t = nowMs - 30 * D;
    while (true) {
      t += (2 + rnd() * 9) * H;
      if (t > nowMs - 0.4 * H) break;
      const p = person(), plan = pick(plans), delivery = plan === "premium" || rnd() < 0.22 ? "nextday" : "second";
      const age = (nowMs - t) / D;
      let status;
      if (age > 3.2) status = rnd() < 0.03 ? "refunded" : rnd() < 0.03 ? "cancelled" : "posted";
      else if (age > 2.2) status = rnd() < 0.5 ? "posted" : "printed";
      else if (age > 1.3) status = pick(["approved", "printed", "proof_sent"]);
      else if (age > 0.4) status = pick(["proof_sent", "proof_sent", "approved"]);
      else status = "paid";
      const paid = new Date(t + 2 * 60e3).toISOString();
      const o = { ...p, created_at: new Date(t).toISOString(), status, source: rnd() < 0.06 ? "manual" : "web", plan, delivery, total_pence: total(plan, delivery), paid_at: paid, events: [] };
      o.events.push({ at: o.created_at, text: o.source === "manual" ? "Made in the admin" : "Order placed on the website" });
      o.events.push({ at: paid, text: `Paid £${(o.total_pence / 100).toFixed(2)} by card (Stripe)` });
      const step = (h, text) => { const at = new Date(t + h * H); if (at.getTime() < nowMs) o.events.push({ at: at.toISOString(), text }); };
      if (["proof_sent", "approved", "printed", "posted", "refunded", "cancelled"].includes(status)) step(3, "To proof → Waiting on customer");
      if (["approved", "printed", "posted", "refunded"].includes(status)) step(20, "Waiting on customer → To print");
      if (["printed", "posted", "refunded"].includes(status)) step(26, "To print → To post");
      if (["posted", "refunded"].includes(status)) { step(30, "To post → Posted"); o.posted_at = new Date(t + 30 * H).toISOString(); if (delivery === "nextday") o.tracking = `TT${Math.floor(1e8 + rnd() * 9e8)}GB`; }
      if (status === "refunded") step(30 + 24 * 6, "Posted → Refunded");
      if (status === "cancelled") step(5, "Waiting on customer → Cancelled");
      o.updated_at = o.events[o.events.length - 1].at;
      orders.push(o);
    }
    // Part-finished orders: people who gave their email but didn't pay.
    let c = nowMs - 28 * D, i = 0;
    while (true) {
      c += (8 + rnd() * 22) * H;
      if (c > nowMs - 1.5 * H) break;
      const p = person(), plan = pick(plans), delivery = plan === "premium" || rnd() < 0.2 ? "nextday" : "second";
      const age = (nowMs - c) / D;
      carts.push({ id: `demo-cart-${String(++i).padStart(10, "0")}`, ...p, created_at: new Date(c).toISOString(), updated_at: new Date(c + 6 * 60e3).toISOString(),
        step: rnd() < 0.4 ? "payment" : "package", plan, delivery, total_pence: total(plan, delivery), contacted_at: age > 2 && rnd() < 0.55 ? new Date(c + 26 * H).toISOString() : null });
    }
    return { orders, carts };
  }
  if (typeof module === "object" && module.exports) module.exports = { make };
  else root.SampleData = { make };
})(typeof globalThis !== "undefined" ? globalThis : this);
