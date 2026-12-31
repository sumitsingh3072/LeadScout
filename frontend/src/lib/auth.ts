/**
 * Sign-in with Neon Auth: a code by email, or Google. Everything goes through /api/auth on this site
 * (api/neon.ts). All other data goes through the LeadScout API, which gets a 15-minute token.
 */

/** False in the demo build, which has no sign-in and runs on sample data. */
export const live = __LIVE__;

export class AuthError extends Error {}

type Session = { email: string };
/** "initial": was already signed in when the page opened. "in" and "out": it just happened. */
type AuthEvent = "initial" | "in" | "out";
type Listener = (event: AuthEvent, session: Session | null) => void;

const VERIFIER = "neon_auth_session_verifier";
/** True when this page load is the way back from Google. */
export const backFromGoogle = live && new URLSearchParams(location.search).has(VERIFIER);

const listeners = new Set<Listener>();
let first: Promise<AuthEvent> | null = null;
let current: Session | null = null;
let cached: { token: string; expires: number } | null = null;
let fetching: Promise<string | null> | null = null;

function explain(status: number, code = "", message = ""): string {
  const text = `${code} ${message}`;
  if (status === 429 || /rate.?limit|too.?many/i.test(text)) return "Too many tries. Wait a minute and try again.";
  if (/otp|code/i.test(text)) return "That code is wrong or has expired. Check it, or ask for a new one.";
  if (/invalid.?email/i.test(text)) return "Check the email address.";
  return "Signing in isn't working right now. Try again in a minute.";
}

async function call<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api/auth/${path}`, {
      method,
      headers: method === "POST" ? { "Content-Type": "application/json" } : undefined,
      body: method === "POST" ? JSON.stringify(body ?? {}) : undefined,
    });
  } catch {
    throw new AuthError("Can't reach LeadScout. Check your connection and try again.");
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw Object.assign(new AuthError(explain(res.status, data?.code, data?.message)), { status: res.status });
  return data as T;
}

async function loadSession(query = "") {
  const s = await call<{ user?: { email: string } } | null>("GET", `get-session${query}`);
  current = s?.user ? { email: s.user.email } : null;
}

function emit(event: AuthEvent) {
  listeners.forEach((l) => l(event, current));
}

/** Runs once per page load. After Google the address holds a one-time value that is swapped for the session. */
function start(): Promise<AuthEvent> {
  first ??= (async () => {
    const url = new URL(location.href);
    const verifier = url.searchParams.get(VERIFIER);
    if (!verifier) {
      await loadSession();
      return "initial";
    }
    url.searchParams.delete(VERIFIER);
    history.replaceState(null, "", url);
    await loadSession(`?${VERIFIER}=${encodeURIComponent(verifier)}`);
    return "in";
  })().catch((): AuthEvent => {
    first = null; // the next check tries again
    return "initial";
  });
  return first;
}

/** Tells the listener where things stand now, then about every change. Returns a way to stop. */
export function onAuth(listener: Listener): () => void {
  listeners.add(listener);
  if (live) start().then((event) => listeners.has(listener) && listener(event, current));
  return () => void listeners.delete(listener);
}

export async function isSignedIn(): Promise<boolean> {
  await start();
  return !!current;
}

/** Sends the browser to Google. */
export async function signInWithGoogle() {
  const home = `${location.origin}${location.pathname}`;
  const { url } = await call<{ url: string }>("POST", "sign-in/social", { provider: "google", callbackURL: home, errorCallbackURL: `${home}?signin=failed` });
  location.assign(url);
}

/** Emails a six-digit code. It works for new and returning people alike. */
export async function sendCode(email: string) {
  await call("POST", "email-otp/send-verification-otp", { email, type: "sign-in" });
}

export async function signInWithCode(email: string, otp: string) {
  await call("POST", "sign-in/email-otp", { email, otp });
  cached = null;
  await loadSession();
  if (!current) throw new AuthError("Your browser blocked the sign-in cookie. Allow cookies for this site and try again.");
  emit("in");
}

export async function signOut() {
  if (!live) return;
  await call("POST", "sign-out");
  signedOut();
}

function signedOut() {
  const was = current;
  cached = null;
  current = null;
  if (was) emit("out");
}

function expiry(token: string): number {
  return JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).exp * 1000;
}

/** A token for the API, renewed a minute before it runs out. Null when signed out. */
export async function accessToken(): Promise<string | null> {
  if (!live) return null;
  if (cached && cached.expires > Date.now() + 60_000) return cached.token;
  fetching ??= call<{ token: string }>("GET", "token")
    .then(({ token }) => {
      cached = { token, expires: expiry(token) };
      return token;
    })
    .catch((e: AuthError & { status?: number }) => {
      if (e.status !== 401) throw e;
      signedOut(); // the session ended on the server
      return null;
    })
    .finally(() => (fetching = null));
  return fetching;
}

/** The website typed on sign-up survives the trip to Google or the inbox, so the first profile run can read it. */
const SITE_KEY = "leadscout-pending-site";
export const pendingSite = {
  set: (site: string) => {
    try {
      if (site.trim()) localStorage.setItem(SITE_KEY, site.trim());
    } catch {
      /* storage may be blocked */
    }
  },
  take: (): string | null => {
    try {
      const v = localStorage.getItem(SITE_KEY);
      localStorage.removeItem(SITE_KEY);
      return v;
    } catch {
      return null;
    }
  },
};
