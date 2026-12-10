import { isAuthenticated } from "./_auth.js";

export default function handler(req, res) {
  res.statusCode = 200;
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify({ authenticated: isAuthenticated(req) }));
}
