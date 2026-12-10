import { LOGIN_MOBILE, LOGIN_PASSWORD, makeAuthCookie, readJsonBody, signToken } from "./_auth.js";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.statusCode = 405;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ error: "Method not allowed" }));
    return;
  }

  const body = await readJsonBody(req);
  const mobile = String(body.mobile || "").trim().replace(/\s+/g, "");
  const password = String(body.password || "");

  if (mobile === LOGIN_MOBILE && password === LOGIN_PASSWORD) {
    const token = signToken(mobile);
    res.statusCode = 200;
    res.setHeader("Set-Cookie", makeAuthCookie(token, req));
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ status: "ok" }));
    return;
  }

  res.statusCode = 401;
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify({ error: "Invalid mobile number or password" }));
}
