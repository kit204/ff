// Admin sign-in: one password, stored only as a scrypt hash; sessions in the database,
// stored as a hash of the cookie's token, so a copy of the database can't be used to sign in.
"use strict";
const crypto = require("node:crypto");
const { db, now } = require("./db");

const COOKIE = "sdp_admin";
const SESSION_HOURS = 12;

function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(pw, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString("hex")}$${hash.toString("hex")}`;
}
function checkPassword(pw, stored) {
  const [kind, saltHex, hashHex] = String(stored || "").split("$");
  if (kind !== "scrypt" || !saltHex || !hashHex) return false;
  const want = Buffer.from(hashHex, "hex");
  const got = crypto.scryptSync(String(pw), Buffer.from(saltHex, "hex"), want.length, { N: 16384, r: 8, p: 1 });
  return crypto.timingSafeEqual(want, got);
}
function storedHash() {
  if (process.env.ADMIN_PASSWORD_HASH) return process.env.ADMIN_PASSWORD_HASH;
  return db.prepare("SELECT value FROM settings WHERE key = 'admin_password'").get()?.value || null;
}
function setPassword(pw) {
  db.prepare("INSERT INTO settings(key, value) VALUES ('admin_password', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(hashPassword(pw));
  db.prepare("DELETE FROM sessions").run(); // signs out everywhere
}

const sha = (t) => crypto.createHash("sha256").update(t).digest("hex");
function createSession() {
  const token = crypto.randomBytes(32).toString("base64url");
  const expires = new Date(Date.now() + SESSION_HOURS * 3600e3).toISOString();
  db.prepare("INSERT INTO sessions(token_hash, created_at, expires_at) VALUES (?, ?, ?)").run(sha(token), now(), expires);
  db.prepare("DELETE FROM sessions WHERE expires_at < ?").run(now());
  return token;
}
function readCookie(req, name) {
  for (const part of String(req.headers.cookie || "").split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return v.join("=");
  }
  return null;
}
function sessionOk(req) {
  const t = readCookie(req, COOKIE);
  if (!t) return false;
  const row = db.prepare("SELECT expires_at FROM sessions WHERE token_hash = ?").get(sha(t));
  return !!row && row.expires_at > now();
}
function endSession(req) {
  const t = readCookie(req, COOKIE);
  if (t) db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(sha(t));
}
function cookie(token, secure) {
  const base = `${COOKIE}=${token}; Path=/admin; HttpOnly; SameSite=Strict${secure ? "; Secure" : ""}`;
  return token ? `${base}; Max-Age=${SESSION_HOURS * 3600}` : `${base}; Max-Age=0`;
}

// Slow down guessing: 8 failed attempts from one address locks it out for 15 minutes.
const fails = new Map();
function lockedOut(ip) {
  const f = fails.get(ip);
  return !!f && f.count >= 8 && Date.now() - f.first < 15 * 60e3;
}
function noteFail(ip) {
  const f = fails.get(ip);
  if (!f || Date.now() - f.first > 15 * 60e3) fails.set(ip, { count: 1, first: Date.now() });
  else f.count++;
}

module.exports = { hashPassword, checkPassword, storedHash, setPassword, createSession, sessionOk, endSession, cookie, lockedOut, noteFail, clearFails: (ip) => fails.delete(ip) };
