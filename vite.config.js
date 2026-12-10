import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import loginHandler from "./api/login.js";
import logoutHandler from "./api/logout.js";
import meHandler from "./api/me.js";

function localAuthPlugin() {
  return {
    name: "local-auth-api",
    configureServer(server) {
      server.middlewares.use("/api/login", (req, res) => loginHandler(req, res));
      server.middlewares.use("/api/logout", (req, res) => logoutHandler(req, res));
      server.middlewares.use("/api/me", (req, res) => meHandler(req, res));
    },
  };
}

export default defineConfig({
  plugins: [react(), localAuthPlugin()],
  css: {
    postcss: {
      plugins: [],
    },
  },
  server: {
    port: 5173,
  },
});
