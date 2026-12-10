import { makeLogoutCookie } from "./_auth.js";

export default function handler(req, res) {
  res.statusCode = 200;
  res.setHeader("Set-Cookie", makeLogoutCookie());
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify({ status: "ok" }));
}
