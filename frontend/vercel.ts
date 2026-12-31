import type { VercelConfig } from "@vercel/config/v1";

// With none of these set the site is the demo, on sample data. With only some, sign-in would break, so stop.
const names = ["API_URL", "NEON_AUTH_BASE_URL", "NEON_AUTH_COOKIE_SECRET", "VITE_CONTACT_EMAIL"];
const missing = names.filter((n) => !process.env[n]?.trim());
if (missing.length && missing.length < names.length) throw new Error(`Add these in Vercel: ${missing.join(", ")}`);
if (!missing.length && process.env.NEON_AUTH_COOKIE_SECRET!.trim().length < 32) throw new Error("NEON_AUTH_COOKIE_SECRET needs 32 characters or more");

const api = process.env.API_URL?.trim().replace(/\/+$/, "");

export const config: VercelConfig = {
  framework: "vite",
  // Next to the Neon database. Vercel's default is Washington, which adds a trip around the world to each sign-in call.
  regions: ["sin1"],
  rewrites: api
    ? [
        { source: "/api/auth/:path*", destination: "/api/neon?path=:path*" },
        { source: "/api/v1/:path*", destination: `${api}/api/v1/:path*` },
      ]
    : [],
};
