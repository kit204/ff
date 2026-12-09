// The database: one SQLite file (data/simply-deed-poll.db), using Node's built-in SQLite.
"use strict";
const path = require("node:path");
const fs = require("node:fs");
const { DatabaseSync } = require("node:sqlite");

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "..", "data");
fs.mkdirSync(DATA_DIR, { recursive: true });
const db = new DatabaseSync(process.env.DB_FILE || path.join(DATA_DIR, "simply-deed-poll.db"));

db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY,
  ref TEXT UNIQUE,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  status TEXT NOT NULL,            -- awaiting_payment, paid (to print), printed (to post), posted, cancelled, refunded
  source TEXT NOT NULL DEFAULT 'web',  -- web or manual
  who TEXT NOT NULL DEFAULT 'self',    -- self or child
  parent_name TEXT NOT NULL DEFAULT '',
  old_name TEXT NOT NULL,
  new_name TEXT NOT NULL,
  addr1 TEXT NOT NULL DEFAULT '',
  town TEXT NOT NULL DEFAULT '',
  postcode TEXT NOT NULL DEFAULT '',
  british INTEGER NOT NULL DEFAULT 1,
  email TEXT NOT NULL DEFAULT '',
  plan TEXT NOT NULL,
  delivery TEXT NOT NULL,
  total_pence INTEGER NOT NULL,
  cart_id TEXT,
  stripe_session TEXT,
  paid_at TEXT,
  posted_at TEXT,
  tracking TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS orders_status ON orders(status);
CREATE INDEX IF NOT EXISTS orders_created ON orders(created_at);
CREATE TABLE IF NOT EXISTS order_events (
  id INTEGER PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  at TEXT NOT NULL,
  text TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS carts (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  step TEXT NOT NULL,              -- package (left while choosing) or payment (left at the payment page)
  who TEXT NOT NULL DEFAULT 'self',
  parent_name TEXT NOT NULL DEFAULT '',
  old_name TEXT NOT NULL DEFAULT '',
  new_name TEXT NOT NULL DEFAULT '',
  addr1 TEXT NOT NULL DEFAULT '',
  town TEXT NOT NULL DEFAULT '',
  postcode TEXT NOT NULL DEFAULT '',
  british INTEGER NOT NULL DEFAULT 1,
  email TEXT NOT NULL,
  plan TEXT NOT NULL,
  delivery TEXT NOT NULL,
  total_pence INTEGER NOT NULL,
  order_id INTEGER REFERENCES orders(id) ON DELETE SET NULL,
  contacted_at TEXT
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`);

// There is no customer approval step: orders from older versions that were waiting on a proof go back to "To print".
db.exec("UPDATE orders SET status = 'paid' WHERE status IN ('proof_sent', 'approved')");

const now = () => new Date().toISOString();
const refFor = (id) => `SDP-${10000 + id}`;

module.exports = { db, now, refFor, DATA_DIR };
