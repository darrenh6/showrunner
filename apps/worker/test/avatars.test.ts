import { describe, expect, it } from "vitest";
import { fetchProfile, refreshProfiles } from "../src/avatars";

const ok = (u: object) => Response.json(u);
const fakeDiscord = (users: Record<string, object | number>) =>
  (async (input: RequestInfo | URL, init?: RequestInit) => {
    const id = String(input).split("/").pop()!;
    expect((init?.headers as Record<string, string>).authorization).toBe("Bot tok");
    const u = users[id];
    if (typeof u === "number") return new Response("x", { status: u });
    return u ? ok(u) : new Response("nope", { status: 404 });
  }) as typeof fetch;

const pic = { id: "123456789012345678", username: "player1", global_name: "Player One", avatar: "abc" };

describe("discord avatar lookup", () => {
  it("returns the display name and avatar picture", async () => {
    const r = await fetchProfile("tok", pic.id, fakeDiscord({ [pic.id]: pic }), 5);
    expect(r).toEqual({ ok: true, profile: { name: "Player One", avatarUrl: `https://cdn.discordapp.com/avatars/${pic.id}/abc.png?size=128`, fetchedAt: 5, source: "bot" } });
  });

  it("falls back to a default avatar when the person has none", async () => {
    const r = await fetchProfile("tok", pic.id, fakeDiscord({ [pic.id]: { ...pic, avatar: null } }));
    expect(r.ok && r.profile.avatarUrl).toMatch(/embed\/avatars\/[0-5]\.png$/);
  });

  it("reports unknown ids, bad tokens and rate limits plainly", async () => {
    const f = fakeDiscord({ bad: 401, slow: 429 });
    expect(await fetchProfile("tok", "123456", f)).toMatchObject({ ok: false, fatal: false });
    expect(await fetchProfile("tok", "bad", f)).toMatchObject({ ok: false, fatal: true, error: "Discord didn't accept your bot token." });
    expect(await fetchProfile("tok", "slow", f)).toMatchObject({ ok: false, fatal: true });
  });
});

describe("refreshProfiles", () => {
  it("fetches new ids, keeps recent ones, and refetches when forced", async () => {
    const calls: string[] = [];
    const f = (async (input: RequestInfo | URL) => {
      calls.push(String(input).split("/").pop()!);
      return ok({ id: "1", username: "u", avatar: "h" });
    }) as typeof fetch;
    const recent = { "111": { name: "old", avatarUrl: "x", fetchedAt: 1000, source: "bot" as const } };
    const a = await refreshProfiles("tok", ["111", "222", "222"], recent, { now: 2000 }, f);
    expect(calls).toEqual(["222"]);  // 111 was fresh, 222 asked once
    expect(a.fetched).toBe(1);
    await refreshProfiles("tok", ["111"], a.profiles, { force: true, now: 2000 }, f);
    expect(calls).toEqual(["222", "111"]);
  });

  it("refreshes a profile that only came from a sign-in, and stops on a fatal error", async () => {
    const calls: string[] = [];
    const f = (async (input: RequestInfo | URL) => {
      calls.push(String(input).split("/").pop()!);
      return new Response("x", { status: 401 });
    }) as typeof fetch;
    const fromLogin = { "111": { avatarUrl: "x", fetchedAt: 1000, source: "login" as const } };
    const r = await refreshProfiles("tok", ["111", "222"], fromLogin, { now: 2000 }, f);
    expect(calls).toEqual(["111"]);  // stopped after the bad token
    expect(r.errors).toEqual(["Discord didn't accept your bot token."]);
    expect(r.profiles["111"]!.source).toBe("login");
  });
});

import { defineTournament } from "@showrunner/core";
import { applyAuthMode, authModeProblem } from "../src/tournaments";

describe("require-Discord switch", () => {
  const cfg = defineTournament({
    slug: "t", name: "T", startsAt: "2026-01-01T00:00:00Z",
    games: [{ id: "a", name: "A" }], teams: [{ id: "x", name: "X" }, { id: "y", name: "Y" }],
    auth: { provider: "discord", adminDiscordIds: ["1"] },
  });

  it("overrides the sign-in method but keeps everything else", () => {
    expect(applyAuthMode(cfg, false).auth).toEqual({ provider: "roster-pick", adminDiscordIds: ["1"] });
    expect(applyAuthMode({ ...cfg, auth: { ...cfg.auth, provider: "roster-pick" } }, true).auth.provider).toBe("discord");
    expect(applyAuthMode(cfg, null)).toBe(cfg);
    expect(applyAuthMode(cfg, undefined)).toBe(cfg);
  });

  it("won't require Discord if sign-in isn't set up", () => {
    expect(authModeProblem({ ADMIN_KEY: "k" }, true)).toMatch(/isn't set up/);
    expect(authModeProblem({ DISCORD_CLIENT_ID: "a", DISCORD_CLIENT_SECRET: "b", SESSION_SECRET: "c" }, true)).toBeNull();
  });

  it("won't turn Discord off without an admin key to get back in", () => {
    expect(authModeProblem({}, false)).toMatch(/ADMIN_KEY/);
    expect(authModeProblem({ ADMIN_KEY: "k" }, false)).toBeNull();
    expect(authModeProblem({}, null)).toBeNull();
  });
});
