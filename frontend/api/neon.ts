/**
 * Passes sign-in requests on to Neon Auth, so its cookies belong to this site. Browsers that block
 * other sites' cookies (Safari, Brave) would refuse them otherwise. vercel.ts sends /api/auth/* here;
 * locally vite.config.ts does.
 */
import { handleAuthProxyRequest } from "@neon/auth/server";

const PREFIX = "/api/auth/";
/** Only what src/lib/auth.ts calls. */
const ALLOWED = new Set([
  "GET get-session",
  "GET token",
  "POST email-otp/send-verification-otp",
  "POST sign-in/email-otp",
  "POST sign-in/social",
  "POST sign-out",
]);

const refuse = (status: number, message: string) => Response.json({ message }, { status });

async function handle(request: Request): Promise<Response> {
  const baseUrl = process.env.NEON_AUTH_BASE_URL?.replace(/\/+$/, "");
  const cookieSecret = process.env.NEON_AUTH_COOKIE_SECRET;
  if (!baseUrl || !cookieSecret) return refuse(503, "Sign-in isn't set up here yet.");

  // Vercel may show the address before or after the rewrite. After it, the path is in ?path=.
  const url = new URL(request.url);
  const path = url.pathname.startsWith(PREFIX) ? url.pathname.slice(PREFIX.length) : (url.searchParams.get("path") ?? "");
  url.searchParams.delete("path");
  if (!ALLOWED.has(`${request.method} ${path}`)) return refuse(404, "Not found.");

  const body = request.method === "POST" ? await request.text() : undefined;
  const response = await handleAuthProxyRequest({
    request: new Request(url, { method: request.method, headers: request.headers, body }),
    path,
    baseUrl,
    cookieSecret,
  });
  response.headers.set("Cache-Control", "no-store");
  return response;
}

export const GET = handle;
export const POST = handle;
