// Fill an empty database with sample orders so the admin can be tried out:  npm run seed
// It refuses to run on a database that already holds orders.
"use strict";
const { db, refFor } = require("./db");
const { make } = require("../admin/sample-data.js");

if (db.prepare("SELECT COUNT(*) n FROM orders").get().n > 0 && !process.argv.includes("--force")) {
  console.error("The database already has orders. Not adding sample data.");
  process.exit(1);
}
const { orders, carts } = make(Date.now());
const ins = db.prepare(`INSERT INTO orders (created_at, updated_at, status, source, who, parent_name, old_name, new_name, addr1, town, postcode, british, email, plan, delivery, total_pence, paid_at, posted_at, tracking)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
const ev = db.prepare("INSERT INTO order_events(order_id, at, text) VALUES (?, ?, ?)");
for (const o of orders) {
  const id = Number(ins.run(o.created_at, o.updated_at, o.status, o.source, o.who, o.parent_name, o.old_name, o.new_name, o.addr1, o.town, o.postcode, o.british ? 1 : 0, o.email, o.plan, o.delivery, o.total_pence, o.paid_at, o.posted_at || null, o.tracking || "").lastInsertRowid);
  db.prepare("UPDATE orders SET ref = ? WHERE id = ?").run(refFor(id), id);
  for (const e of o.events) ev.run(id, e.at, e.text);
}
const insC = db.prepare(`INSERT INTO carts (id, created_at, updated_at, step, who, parent_name, old_name, new_name, addr1, town, postcode, british, email, plan, delivery, total_pence, contacted_at)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
for (const c of carts) insC.run(c.id, c.created_at, c.updated_at, c.step, c.who, c.parent_name, c.old_name, c.new_name, c.addr1, c.town, c.postcode, c.british ? 1 : 0, c.email, c.plan, c.delivery, c.total_pence, c.contacted_at);
console.log(`Added ${orders.length} sample orders and ${carts.length} part-finished orders.`);
