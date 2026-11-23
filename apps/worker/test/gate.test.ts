import { describe, expect, it } from "vitest";
import type { Env } from "../src/auth";
import { getSessionUser, handleAuth, safeReturn } from "../src/discord";
import { basePath, gate, safeNext } from "../src/gate";
import { LimiterRoom } from "../src/limiter";
import { sign } from "../src/session";

// real LimiterRoom on in-memory storage in place of the namespace
function fakeLimiter(): Env["LOGIN_LIMITER"] {
  const rooms = new Map<string, LimiterRoom>();
  const room = (name: string) => {
    if (!rooms.has(name)) {
      const kv = new Map<string, unknown>();
      const storage = { get: async (k: string) => kv.get(k), put: async (k: string, v: unknown) => void kv.set(k, v), delete: async (k: string) => void kv.delete(k) };
      rooms.set(name, new LimiterRoom({ storage } as unknown as DurableObjectState));
    }
    return rooms.get(name)!;
  };
  return {
    idFromName: (n: string) => n,
    get: (id: string) => ({ fetch: (u: string) => room(id).fetch(new Request(u)) }),
  } as unknown as Env["LOGIN_LIMITER"];
}

const mkEnv = (extra: Partial<Env> = {}): Env =>
  ({ SITE_PASSWORD: "hunter2", SESSION_SECRET: "s3cret", PUBLIC_URL: "https://example.test", LOGIN_LIMITER: fakeLimiter(), ...extra }) as unknown as Env;

const BASE = "/live";
const page = (path: string, init: RequestInit & { ip?: string } = {}) => {
  const { ip, ...rest } = init;
  const headers = new Headers(rest.headers);
  if (ip) headers.set("cf-connecting-ip", ip);
  return new Request(`https://example.test${path}`, { ...rest, headers });
};
const html = { accept: "text/html" };
const post = (password: string, next = "/live/admin", ip = "1.1.1.1", cookie?: string) =>
  page("/login", {
    method: "POST", ip,
    headers: { "content-type": "application/x-www-form-urlencoded", ...(cookie ? { cookie } : {}) },
    body: new URLSearchParams({ password, next }),
  });
const setCookies = (r: Response) => (r.headers as Headers & { getSetCookie(): string[] }).getSetCookie();
const gateCookie = (r: Response) => setCookies(r).find((c) => c.startsWith("sr_gate="))?.split(";")[0] ?? "";

describe("site password gate", () => {
  it("locks the site (503) when no password is configured", async () => {
    const r = await gate(page("/", { headers: html }), mkEnv({ SITE_PASSWORD: undefined }), BASE);
    expect(r!.status).toBe(503);
  });

  it("can be switched off for local development", async () => {
    expect(await gate(page("/"), mkEnv({ SITE_GATE: "off" }), BASE)).toBeNull();
  });

  it("sends visitors without a cookie to the login page, and API calls get 401", async () => {
    const nav = await gate(page("/admin?x=1", { headers: html }), mkEnv(), BASE);
    expect(nav!.status).toBe(302);
    expect(nav!.headers.get("location")).toBe("/live/login?next=%2Flive%2Fadmin%3Fx%3D1");
    const api = await gate(page("/api/tournaments"), mkEnv(), BASE);
    expect(api!.status).toBe(401);
    const ws = await gate(page("/t/x/ws", { headers: { upgrade: "websocket" } }), mkEnv(), BASE);
    expect(ws!.status).toBe(401);
  });

  it("shows the login form", async () => {
    const r = await gate(page("/login?next=/live/admin"), mkEnv(), BASE);
    expect(r!.status).toBe(200);
    expect(await r!.text()).toContain('action="/live/login"');
  });

  it("accepts the right password, sets a cookie, and that cookie then grants access", async () => {
    const env = mkEnv();
    const ok = await gate(post("hunter2"), env, BASE);
    expect(ok!.status).toBe(302);
    expect(ok!.headers.get("location")).toBe("/live/admin");
    const cookie = gateCookie(ok!);
    const attrs = setCookies(ok!)[0]!;
    for (const a of ["Path=/live;", "HttpOnly", "SameSite=Lax", "Secure"]) expect(attrs).toContain(a);
    expect(cookie).not.toBe("");
    expect(await gate(page("/anything", { headers: { cookie } }), env, BASE)).toBeNull();
  });

  it("rejects a wrong password", async () => {
    const r = await gate(post("nope"), mkEnv(), BASE);
    expect(r!.status).toBe(401);
    expect(gateCookie(r!)).toBe("");
  });

  it("rejects forged cookies, and logs everyone out when the password changes", async () => {
    const env = mkEnv();
    const cookie = gateCookie((await gate(post("hunter2"), env, BASE))!);
    expect((await gate(page("/x", { headers: { cookie: cookie.slice(0, -3) + "xxx" } }), env, BASE))!.status).toBe(401);
    const rotated = mkEnv({ SITE_PASSWORD: "new-password", LOGIN_LIMITER: env.LOGIN_LIMITER });
    expect((await gate(page("/x", { headers: { cookie } }), rotated, BASE))!.status).toBe(401);
  });

  it("blocks an address after 5 wrong tries, even with the right password, but not others", async () => {
    const env = mkEnv();
    for (let i = 0; i < 5; i++) expect((await gate(post("bad", "/live/", "9.9.9.9"), env, BASE))!.status).toBe(401);
    const blocked = await gate(post("hunter2", "/live/", "9.9.9.9"), env, BASE);
    expect(blocked!.status).toBe(429);
    expect(gateCookie(blocked!)).toBe("");
    expect((await gate(post("hunter2", "/live/", "8.8.8.8"), env, BASE))!.status).toBe(302);
  });

  it("a successful login resets the failure count", async () => {
    const env = mkEnv();
    for (let i = 0; i < 4; i++) await gate(post("bad", "/live/", "7.7.7.7"), env, BASE);
    expect((await gate(post("hunter2", "/live/", "7.7.7.7"), env, BASE))!.status).toBe(302);
    for (let i = 0; i < 4; i++) expect((await gate(post("bad", "/live/", "7.7.7.7"), env, BASE))!.status).toBe(401);
  });

  it("only redirects to paths inside the app after login", () => {
    expect(safeNext("/live/admin?a=1", BASE)).toBe("/live/admin?a=1");
    expect(safeNext("//evil.test", BASE)).toBe("/live/");
    expect(safeNext("https://evil.test", BASE)).toBe("/live/");
    expect(safeNext("/other-app", BASE)).toBe("/live/");
    expect(safeNext("/live/login", BASE)).toBe("/live/");
    expect(safeNext(null, "")).toBe("/");
  });

  it("base path defaults to /live and can be the root", () => {
    expect(basePath({})).toBe("/live");
    expect(basePath({ BASE_PATH: "/events/" })).toBe("/events");
    expect(basePath({ BASE_PATH: "" })).toBe("");
    expect(basePath({ BASE_PATH: "/" })).toBe("");
  });
});

describe("sign-in under /live", () => {
  const env = { DISCORD_CLIENT_ID: "cid", DISCORD_CLIENT_SECRET: "cs", SESSION_SECRET: "s3cret", PUBLIC_URL: "https://example.test" } as unknown as Env;

  it("uses the /live callback address and scopes cookies to /live", async () => {
    const r = await handleAuth(page("/auth/discord/login?return=/live/admin"), env, fetch, "/live");
    const loc = new URL(r!.headers.get("location")!);
    expect(loc.searchParams.get("redirect_uri")).toBe("https://example.test/live/auth/discord/callback");
    expect(setCookies(r!)[0]).toContain("Path=/live/auth");
  });

  it("only returns to paths inside /live, and logout stays inside it", async () => {
    expect(safeReturn("/live/admin", "/live")).toBe("/live/admin");
    expect(safeReturn("/elsewhere", "/live")).toBe("/live/");
    const out = await handleAuth(page("/auth/logout", { method: "POST" }), env, fetch, "/live");
    expect(out!.headers.get("location")).toBe("/live/");
    expect(setCookies(out!)[0]).toContain("Path=/live");
  });

  it("with no base path, sign-out clears the one cookie once", async () => {
    const out = await handleAuth(page("/auth/logout", { method: "POST" }), env, fetch, "");
    expect(setCookies(out!).filter((c) => c.startsWith("sr_session="))).toHaveLength(1);
  });

  it("when an old and a new login cookie both arrive, the first (most specific) one is used", async () => {
    const good = await sign("s3cret", { id: "111111111111111111", name: "New", exp: Date.now() + 60_000 });
    const stale = await sign("s3cret", { id: "222222222222222222", name: "Old", exp: Date.now() + 60_000 });
    const req = new Request("https://example.test/t/t/ws", { headers: { cookie: `sr_session=${good}; sr_session=${stale}` } });
    expect((await getSessionUser(env, req))?.name).toBe("New");
  });
});
