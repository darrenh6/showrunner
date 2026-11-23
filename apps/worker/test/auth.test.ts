import { describe, expect, it } from "vitest";
import { defineTournament } from "@showrunner/core";
import { type Env, resolveActor } from "../src/auth";
import { getSessionUser, handleAuth, safeReturn } from "../src/discord";
import { sign, verify } from "../src/session";

const env = {
  DISCORD_CLIENT_ID: "cid",
  DISCORD_CLIENT_SECRET: "csecret",
  SESSION_SECRET: "test-secret",
  PUBLIC_URL: "https://example.test",
  ADMIN_KEY: "adminkey",
} as unknown as Env;

const cfg = defineTournament({
  slug: "t", name: "T", startsAt: "2026-01-01T00:00:00Z",
  games: [{ id: "a", name: "A" }],
  teams: [{ id: "x", name: "X" }, { id: "y", name: "Y" }],
  roster: [
    { id: "p1", name: "P1", teamId: "x", discordId: "111111111111111111" },
    { id: "p2", name: "P2", teamId: "y" },
  ],
  auth: { provider: "discord", adminDiscordIds: ["999999999999999999"] },
});

const fakeDiscord = (async (input: RequestInfo | URL) => {
  const u = String(input);
  if (u.endsWith("/oauth2/token")) return Response.json({ access_token: "tok" });
  if (u.endsWith("/users/@me")) return Response.json({ id: "111111111111111111", username: "pl1", global_name: "Player One", avatar: "abc" });
  return new Response("nope", { status: 404 });
}) as typeof fetch;

const setCookies = (res: Response): string[] =>
  (res.headers as Headers & { getSetCookie(): string[] }).getSetCookie();

const cookieOf = (res: Response, name: string) =>
  setCookies(res).find((c) => c.startsWith(`${name}=`))?.split(";")[0]?.slice(name.length + 1) ?? "";

async function signIn(): Promise<string> {
  const login = await handleAuth(new Request("https://example.test/auth/discord/login?return=/admin"), env);
  expect(login!.status).toBe(302);
  const loc = new URL(login!.headers.get("location")!);
  expect(loc.origin + loc.pathname).toBe("https://discord.com/oauth2/authorize");
  expect(loc.searchParams.get("redirect_uri")).toBe("https://example.test/auth/discord/callback");
  expect(loc.searchParams.get("scope")).toBe("identify");
  const nonce = cookieOf(login!, "sr_oauth");
  const cb = await handleAuth(
    new Request(`https://example.test/auth/discord/callback?code=c&state=${loc.searchParams.get("state")}`, {
      headers: { cookie: `sr_oauth=${nonce}` },
    }),
    env,
    fakeDiscord,
  );
  expect(cb!.status).toBe(302);
  expect(cb!.headers.get("location")).toBe("/admin");
  return cookieOf(cb!, "sr_session");
}

const withSession = (token: string, qs = "") =>
  new Request(`https://example.test/t/t/ws${qs}`, { headers: { cookie: `sr_session=${token}` } });

describe("session tokens", () => {
  it("round-trips, and rejects tampering and expiry", async () => {
    const t = await sign("k", { exp: Date.now() + 1000, id: "1" });
    expect((await verify<{ id: string; exp: number }>("k", t))?.id).toBe("1");
    expect(await verify("other", t)).toBeNull();
    expect(await verify("k", t.slice(0, -2) + "xx")).toBeNull();
    expect(await verify("k", await sign("k", { exp: Date.now() - 1 }))).toBeNull();
    expect(await verify("k", "garbage")).toBeNull();
  });
});

describe("discord oauth flow", () => {
  it("logs in and sets a session cookie that identifies the user", async () => {
    const token = await signIn();
    const user = await getSessionUser(env, withSession(token));
    expect(user).toMatchObject({ id: "111111111111111111", name: "Player One", avatar: "abc" });
    const me = await (await handleAuth(new Request("https://example.test/auth/me", { headers: { cookie: `sr_session=${token}` } }), env))!.json();
    expect(me).toMatchObject({ enabled: true, user: { id: "111111111111111111", name: "Player One" } });
  });

  it("rejects a callback whose nonce cookie does not match", async () => {
    const login = await handleAuth(new Request("https://example.test/auth/discord/login"), env);
    const state = new URL(login!.headers.get("location")!).searchParams.get("state");
    const cb = await handleAuth(
      new Request(`https://example.test/auth/discord/callback?code=c&state=${state}`, { headers: { cookie: "sr_oauth=wrong" } }),
      env, fakeDiscord,
    );
    expect(cb!.status).toBe(400);
  });

  it("rejects a forged state", async () => {
    const state = await sign("not-our-secret", { n: "n", r: "/", exp: Date.now() + 1000 });
    const cb = await handleAuth(
      new Request(`https://example.test/auth/discord/callback?code=c&state=${state}`, { headers: { cookie: "sr_oauth=n" } }),
      env, fakeDiscord,
    );
    expect(cb!.status).toBe(400);
  });

  it("reports 501 when Discord is not configured", async () => {
    const r = await handleAuth(new Request("https://example.test/auth/discord/login"), {} as Env);
    expect(r!.status).toBe(501);
  });

  it("only allows relative return paths", () => {
    expect(safeReturn("/admin?x=1")).toBe("/admin?x=1");
    expect(safeReturn("//evil.com")).toBe("/");
    expect(safeReturn("https://evil.com")).toBe("/");
    expect(safeReturn("/\\evil.com")).toBe("/");
    expect(safeReturn(null)).toBe("/");
  });

  it("logout clears the cookie and needs POST", async () => {
    expect((await handleAuth(new Request("https://example.test/auth/logout"), env))!.status).toBe(405);
    const r = await handleAuth(new Request("https://example.test/auth/logout", { method: "POST" }), env);
    expect(setCookies(r!)[0]).toContain("Max-Age=0");
  });
});

describe("actor resolution", () => {
  it("matches a signed-in user to the roster by Discord id", async () => {
    const token = await signIn();
    expect(await resolveActor(env, cfg, withSession(token))).toEqual({ role: "player", rosterId: "p1" });
  });

  it("makes configured Discord ids admin", async () => {
    const token = await sign("test-secret", { id: "999999999999999999", name: "Boss", exp: Date.now() + 1000 });
    expect((await resolveActor(env, cfg, withSession(token))).role).toBe("admin");
  });

  it("treats signed-in strangers and anonymous visitors as viewers", async () => {
    const stranger = await sign("test-secret", { id: "555555555555555555", name: "Nobody", exp: Date.now() + 1000 });
    expect((await resolveActor(env, cfg, withSession(stranger))).role).toBe("viewer");
    expect((await resolveActor(env, cfg, new Request("https://example.test/t/t/ws"))).role).toBe("viewer");
  });

  it("ignores ?player= in discord mode but honours it in roster-pick mode", async () => {
    const req = new Request("https://example.test/t/t/ws?player=p2");
    expect((await resolveActor(env, cfg, req)).role).toBe("viewer");
    const pick = { ...cfg, auth: { ...cfg.auth, provider: "roster-pick" as const } };
    expect(await resolveActor(env, pick, req)).toEqual({ role: "player", rosterId: "p2" });
  });

  it("accepts the admin key as a fallback, and rejects a wrong one", async () => {
    expect((await resolveActor(env, cfg, new Request("https://example.test/t/t/ws?key=adminkey"))).role).toBe("admin");
    expect((await resolveActor(env, cfg, new Request("https://example.test/t/t/ws?key=nope"))).role).toBe("viewer");
  });
});
