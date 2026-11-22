import type { Env } from "./auth";
import { randomToken, sign, verify } from "./session";

export interface SessionUser {
  id: string;
  name: string;
  avatar?: string;  // discord avatar hash
}

const SESSION_COOKIE = "sr_session";
const OAUTH_COOKIE = "sr_oauth";
const SESSION_MS = 3 * 24 * 60 * 60 * 1000;
const STATE_MS = 10 * 60 * 1000;

export function parseCookies(request: Request): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const i = part.indexOf("=");
    // most specific path comes first, keep the first on repeats
    const name = part.slice(0, i).trim();
    if (i > 0 && !(name in out)) out[name] = part.slice(i + 1).trim();
  }
  return out;
}

export async function getSessionUser(env: Env, request: Request): Promise<SessionUser | null> {
  const token = parseCookies(request)[SESSION_COOKIE];
  if (!token || !env.SESSION_SECRET) return null;
  const p = await verify<SessionUser & { exp: number }>(env.SESSION_SECRET, token);
  return p ? { id: p.id, name: p.name, avatar: p.avatar } : null;
}

const publicUrl = (env: Env, request: Request) =>
  (env.PUBLIC_URL ?? new URL(request.url).origin).replace(/\/$/, "");

// in-app relative paths only, no open redirects
export function safeReturn(value: string | null, basePath = ""): string {
  const home = `${basePath}/`;
  if (!value || !/^\/(?![/\\])/.test(value)) return home;
  if (basePath && !(value === basePath || value.startsWith(`${basePath}/`) || value.startsWith(`${basePath}?`))) return home;
  return value;
}

function cookie(name: string, value: string, opts: { path: string; maxAgeSec: number; secure: boolean }) {
  return `${name}=${value}; Path=${opts.path}; Max-Age=${opts.maxAgeSec}; HttpOnly; SameSite=Lax${opts.secure ? "; Secure" : ""}`;
}

function redirect(location: string, cookies: string[] = [], status = 302) {
  const headers = new Headers({ location, "cache-control": "no-store" });
  for (const c of cookies) headers.append("set-cookie", c);
  return new Response(null, { status, headers });
}

const text = (body: string, status: number) =>
  new Response(body, { status, headers: { "content-type": "text/plain", "cache-control": "no-store" } });

// null when the path is not ours
export async function handleAuth(
  request: Request,
  env: Env,
  fetchImpl: typeof fetch = fetch,
  basePath = "",
): Promise<Response | null> {
  const url = new URL(request.url);
  const secure = publicUrl(env, request).startsWith("https:");
  const configured = env.DISCORD_CLIENT_ID && env.DISCORD_CLIENT_SECRET && env.SESSION_SECRET;

  switch (url.pathname) {
    case "/auth/me": {
      const u = await getSessionUser(env, request);
      return Response.json(
        {
          enabled: !!configured,
          user: u && {
            id: u.id,
            name: u.name,
            avatarUrl: u.avatar ? `https://cdn.discordapp.com/avatars/${u.id}/${u.avatar}.png?size=128` : undefined,
          },
        },
        { headers: { "cache-control": "no-store" } },
      );
    }

    case "/auth/discord/login": {
      if (!configured) return text("Discord sign-in isn't set up on this server.", 501);
      const nonce = randomToken();
      const state = await sign(env.SESSION_SECRET!, {
        n: nonce,
        r: safeReturn(url.searchParams.get("return"), basePath),
        exp: Date.now() + STATE_MS,
      });
      const authorize = new URL("https://discord.com/oauth2/authorize");
      authorize.search = new URLSearchParams({
        client_id: env.DISCORD_CLIENT_ID!,
        response_type: "code",
        redirect_uri: `${publicUrl(env, request)}${basePath}/auth/discord/callback`,
        scope: "identify",
        state,
        prompt: "none",
      }).toString();
      return redirect(authorize.toString(), [
        cookie(OAUTH_COOKIE, nonce, { path: `${basePath}/auth`, maxAgeSec: STATE_MS / 1000, secure }),
      ]);
    }

    case "/auth/discord/callback": {
      if (!configured) return text("Discord sign-in isn't set up on this server.", 501);
      const code = url.searchParams.get("code");
      const stateToken = url.searchParams.get("state");
      const state = stateToken
        ? await verify<{ n: string; r: string; exp: number }>(env.SESSION_SECRET!, stateToken)
        : null;
      if (!code || !state || parseCookies(request)[OAUTH_COOKIE] !== state.n)
        return text("Sign-in failed or expired. Please try again.", 400);

      const tokenRes = await fetchImpl("https://discord.com/api/oauth2/token", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_id: env.DISCORD_CLIENT_ID!,
          client_secret: env.DISCORD_CLIENT_SECRET!,
          grant_type: "authorization_code",
          code,
          redirect_uri: `${publicUrl(env, request)}${basePath}/auth/discord/callback`,
        }),
      });
      if (!tokenRes.ok) return text("Discord didn't accept your sign-in.", 400);
      const { access_token } = (await tokenRes.json()) as { access_token?: string };
      if (!access_token) return text("Discord didn't accept your sign-in.", 400);

      const meRes = await fetchImpl("https://discord.com/api/users/@me", {
        headers: { authorization: `Bearer ${access_token}` },
      });
      if (!meRes.ok) return text("Your Discord profile couldn't be read.", 400);
      const me = (await meRes.json()) as { id: string; username: string; global_name?: string | null; avatar?: string | null };

      const session = await sign(env.SESSION_SECRET!, {
        id: me.id,
        name: me.global_name || me.username,
        avatar: me.avatar ?? undefined,
        exp: Date.now() + SESSION_MS,
      });
      return redirect(safeReturn(state.r, basePath), [
        cookie(SESSION_COOKIE, session, { path: basePath || "/", maxAgeSec: SESSION_MS / 1000, secure }),
        cookie(OAUTH_COOKIE, "", { path: `${basePath}/auth`, maxAgeSec: 0, secure }),
      ]);
    }

    case "/auth/logout": {
      if (request.method !== "POST") return text("Use POST.", 405);
      return redirect(
        `${basePath}/`,
        [cookie(SESSION_COOKIE, "", { path: basePath || "/", maxAgeSec: 0, secure })],
        303,
      );
    }
  }
  return null;
}
