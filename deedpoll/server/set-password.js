// Set or change the admin password:  npm run set-password
// Changing it signs out every device that is signed in.
"use strict";
const readline = require("node:readline");
const { setPassword } = require("./auth");

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const fromEnv = process.env.NEW_ADMIN_PASSWORD;
function done(pw) {
  if (!pw || pw.length < 12) { console.error("Use at least 12 characters."); process.exit(1); }
  setPassword(pw);
  console.log("Admin password saved. Sign in at /admin.");
  process.exit(0);
}
if (fromEnv) done(fromEnv);
else rl.question("New admin password (12+ characters): ", (pw) => { rl.close(); done(pw.trim()); });
