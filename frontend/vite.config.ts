import path from "node:path";
import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

/** Runs api/neon.ts on the dev server, as Vercel does online. */
function neonAuth(): Plugin {
  return {
    name: "neon-auth",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use("/api/auth", async (req, res, next) => {
        try {
          const { GET, POST } = await import("./api/neon");
          const chunks: Buffer[] = [];
          for await (const c of req) chunks.push(c as Buffer);
          const headers = new Headers();
          for (const [k, v] of Object.entries(req.headers)) if (v !== undefined) headers.set(k, Array.isArray(v) ? v.join(", ") : v);
          const request = new Request(`http://${req.headers.host}${req.originalUrl}`, {
            method: req.method,
            headers,
            body: req.method === "POST" ? Buffer.concat(chunks).toString() : undefined,
          });
          const response = await (req.method === "POST" ? POST : GET)(request);
          res.statusCode = response.status;
          response.headers.forEach((v, k) => k !== "set-cookie" && k !== "content-encoding" && res.setHeader(k, v));
          res.setHeader("set-cookie", response.headers.getSetCookie());
          res.end(Buffer.from(await response.arrayBuffer()));
        } catch (e) {
          next(e);
        }
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, __dirname, "");
  for (const k of ["NEON_AUTH_BASE_URL", "NEON_AUTH_COOKIE_SECRET"]) if (env[k]) process.env[k] = env[k];
  // Shown on privacy.html and terms.html.
  process.env.VITE_CONTACT_EMAIL = env.VITE_CONTACT_EMAIL?.trim() || "contact@example.com";
  return {
    base: "./",
    build: { rolldownOptions: { input: ["index.html", "privacy.html", "terms.html"] } },
    plugins: [react(), tailwindcss(), neonAuth()],
    resolve: { alias: { "@": path.resolve(__dirname, "./src") } },
    // Without Neon Auth the build is the demo, on sample data.
    define: { __LIVE__: JSON.stringify(!!env.NEON_AUTH_BASE_URL?.trim()) },
    // Locally the backend runs on :8000; online, vercel.ts sends /api/v1 to the API.
    // Set API_PROXY to point at a backend on another port.
    server: { proxy: { "/api/v1": env.API_PROXY || "http://localhost:8000" } },
  };
});
