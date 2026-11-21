import type { Env } from "./auth";
import { parseCookies } from "./discord";
import { fingerprint, safeEqual, sign, verify } from "./session";

const COOKIE = "sr_gate";
const GATE_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_PASSWORD_LENGTH = 200;

// "" serves from the root
export function basePath(env: Pick<Env, "BASE_PATH">): string {
  const raw = (env.BASE_PATH ?? "/live").trim().replace(/^\/+|\/+$/g, "");
  return raw ? `/${raw}` : "";
}

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

// in-app paths only, never the login page
export function safeNext(next: string | null, base: string): string {
  const home = `${base}/`;
  if (!next || !/^\/(?![/\\])/.test(next)) return home;
  if (base && !(next === base || next.startsWith(`${base}/`) || next.startsWith(`${base}?`))) return home;
  if (next.startsWith(`${base}/login`)) return home;
  return next;
}

const secure = (env: Env, request: Request) => (env.PUBLIC_URL ?? new URL(request.url).origin).startsWith("https:");

async function limiter(env: Env, request: Request, action: "check" | "fail" | "ok") {
  const ip = request.headers.get("cf-connecting-ip") ?? "local";
  const stub = env.LOGIN_LIMITER.get(env.LOGIN_LIMITER.idFromName(ip));
  return (await (await stub.fetch(`https://limiter/${action}`)).json()) as { blocked: boolean; retryAfter: number };
}

async function passwordOk(env: Env, attempt: string): Promise<boolean> {
  const [a, b] = await Promise.all([
    fingerprint(env.SESSION_SECRET!, `pw:${attempt.slice(0, MAX_PASSWORD_LENGTH)}`),
    fingerprint(env.SESSION_SECRET!, `pw:${env.SITE_PASSWORD}`),
  ]);
  return safeEqual(a, b);
}

// cookie is bound to the password so changing it logs everyone out
async function hasAccess(env: Env, request: Request): Promise<boolean> {
  const token = parseCookies(request)[COOKIE];
  if (!token) return false;
  const p = await verify<{ v: string; exp: number }>(env.SESSION_SECRET!, token);
  if (!p) return false;
  return safeEqual(p.v, await fingerprint(env.SESSION_SECRET!, `gate:${env.SITE_PASSWORD}`));
}

async function accessCookie(env: Env, request: Request, base: string): Promise<string> {
  const token = await sign(env.SESSION_SECRET!, {
    v: await fingerprint(env.SESSION_SECRET!, `gate:${env.SITE_PASSWORD}`),
    exp: Date.now() + GATE_MS,
  });
  return `${COOKIE}=${token}; Path=${base || "/"}; Max-Age=${GATE_MS / 1000}; HttpOnly; SameSite=Lax${secure(env, request) ? "; Secure" : ""}`;
}

const text = (body: string, status: number, extra: Record<string, string> = {}) =>
  new Response(body, { status, headers: { "content-type": "text/plain", "cache-control": "no-store", ...extra } });

function redirect(location: string, cookie?: string) {
  const headers = new Headers({ location, "cache-control": "no-store" });
  if (cookie) headers.append("set-cookie", cookie);
  return new Response(null, { status: 302, headers });
}

function loginPage(base: string, next: string, message = "", status = 200) {
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><meta name="color-scheme" content="light dark"><title>Enter the password</title>
<script>(function(){var t;try{t=localStorage.getItem("sr.theme")}catch(e){}if(t!=="light"&&t!=="dark")t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";document.documentElement.setAttribute("data-theme",t)})()</script>
<style>
  :root{--bg:#edf2fb;--surface:#ffffff;--line:#ccdbfd;--line-strong:#abc4ff;--text:#1b2b4b;--muted:#55668a;--heading:#1f3a73;--primary:#3d6fc4;--input-bg:#f7f9fe;--danger:#b4233c;color-scheme:light}
  :root[data-theme=dark]{--bg:#14161b;--surface:#1e2128;--line:#2b303a;--line-strong:#3a4150;--text:#eef1f6;--muted:#98a2b3;--heading:#eef1f6;--input-bg:#14161b;--danger:color-mix(in srgb,#b4233c 40%,#fff);color-scheme:dark}
  *{box-sizing:border-box}
  body{margin:0;min-height:100vh;display:grid;place-items:center;background:var(--bg);color:var(--text);font:400 15px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI","Helvetica Neue",Arial,sans-serif}
  form{width:min(360px,calc(100vw - 32px));padding:24px;background:var(--surface);border:1px solid var(--line);border-radius:4px;border-top:3px solid var(--primary)}
  h1{margin:0 0 16px;font-size:20px;font-weight:700;color:var(--heading)}
  p{margin:0 0 12px}
  label{display:block;font-size:11px;font-weight:600;letter-spacing:.1em;text-transform:uppercase;color:var(--muted)}
  input[type=password]{display:block;width:100%;margin-top:6px;padding:10px 12px;background:var(--input-bg);color:var(--text);border:1px solid var(--line-strong);border-radius:4px;font:inherit;text-transform:none;letter-spacing:normal}
  input[type=password]:focus{outline:none;border-color:var(--primary);box-shadow:0 0 0 1px var(--primary)}
  button{width:100%;height:44px;background:var(--primary);color:#fff;border:0;border-radius:4px;font:600 12px -apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif;letter-spacing:.1em;text-transform:uppercase;cursor:pointer}
  button:focus-visible,input:focus-visible{outline:2px solid var(--primary);outline-offset:2px}
  [role=alert]{color:var(--danger)}
</style></head><body>
<form method="post" action="${escapeHtml(base)}/login">
  <h1>Enter the password</h1>
  ${message ? `<p role="alert">${escapeHtml(message)}</p>` : ""}
  <input type="hidden" name="next" value="${escapeHtml(next)}">
  <p><label>Password <input name="password" type="password" autocomplete="current-password" autofocus required maxlength="${MAX_PASSWORD_LENGTH}"></label></p>
  <p><button type="submit">Enter</button></p>
</form></body></html>`;
  return new Response(html, {
    status,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "referrer-policy": "no-referrer" },
  });
}

// returns a response if it blocks or handles the request, else null
// base path is already stripped
export async function gate(request: Request, env: Env, base: string): Promise<Response | null> {
  if (env.SITE_GATE === "off") return null;
  if (!env.SITE_PASSWORD || !env.SESSION_SECRET)
    return text("This site is locked until you set SITE_PASSWORD and SESSION_SECRET.", 503);

  const url = new URL(request.url);

  if (url.pathname === "/login") {
    const next = safeNext(request.method === "POST" ? null : url.searchParams.get("next"), base);
    if (request.method === "GET") {
      return (await hasAccess(env, request)) ? redirect(next) : loginPage(base, next);
    }
    if (request.method !== "POST") return text("Method not allowed.", 405);

    const form = await request.formData().catch(() => null);
    const target = safeNext(String(form?.get("next") ?? ""), base);
    const lim = await limiter(env, request, "check");
    if (lim.blocked)
      return loginPage(base, target, `You've entered too many wrong passwords. Try again in ${Math.ceil(lim.retryAfter / 60)} minutes.`, 429);
    if (await passwordOk(env, String(form?.get("password") ?? ""))) {
      await limiter(env, request, "ok");
      return redirect(target, await accessCookie(env, request, base));
    }
    await limiter(env, request, "fail");
    return loginPage(base, target, "That password isn't right.", 401);
  }

  if (await hasAccess(env, request)) return null;

  const wantsPage = request.method === "GET" && (request.headers.get("accept") ?? "").includes("text/html");
  if (wantsPage) {
    return redirect(`${base}/login?next=${encodeURIComponent(`${base}${url.pathname}${url.search}`)}`);
  }
  return text("You need the password to get in.", 401);
}
