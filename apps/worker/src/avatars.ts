import { type Profile, discordAvatarUrl } from "@showrunner/core";

const DAY_MS = 24 * 60 * 60 * 1000;

export type FetchResult =
  | { ok: true; profile: Profile }
  | { ok: false; error: string; fatal: boolean };

// any bot token works, the bot does not need to be in your server
export async function fetchProfile(
  token: string,
  userId: string,
  fetchImpl: typeof fetch = fetch,
  now = Date.now(),
): Promise<FetchResult> {
  const res = await fetchImpl(`https://discord.com/api/v10/users/${encodeURIComponent(userId)}`, {
    headers: { authorization: `Bot ${token}`, "user-agent": "DiscordBot (showrunner, 1.0)" },
  });
  if (res.status === 401) return { ok: false, fatal: true, error: "Discord didn't accept your bot token." };
  if (res.status === 429) return { ok: false, fatal: true, error: "Discord is asking you to slow down. Try again in a minute." };
  if (res.status === 404) return { ok: false, fatal: false, error: `No Discord account has the ID ${userId}.` };
  if (!res.ok) return { ok: false, fatal: false, error: `Discord returned ${res.status} for ${userId}.` };
  const u = (await res.json()) as { id: string; username: string; global_name?: string | null; avatar?: string | null };
  return {
    ok: true,
    profile: { name: u.global_name || u.username, avatarUrl: discordAvatarUrl(u.id, u.avatar), fetchedAt: now, source: "bot" },
  };
}

// sequential. skips profiles fetched within a day unless force
// stops at the first fatal error (bad token, rate limit)
export async function refreshProfiles(
  token: string,
  ids: string[],
  existing: Record<string, Profile>,
  opts: { force?: boolean; now?: number } = {},
  fetchImpl: typeof fetch = fetch,
): Promise<{ profiles: Record<string, Profile>; errors: string[]; fetched: number }> {
  const now = opts.now ?? Date.now();
  const profiles = { ...existing };
  const errors: string[] = [];
  let fetched = 0;
  for (const id of new Set(ids)) {
    const have = profiles[id];
    if (!opts.force && have?.source === "bot" && now - have.fetchedAt < DAY_MS) continue;
    const r = await fetchProfile(token, id, fetchImpl, now);
    if (r.ok) { profiles[id] = r.profile; fetched++; continue; }
    errors.push(r.error);
    if (r.fatal) break;
  }
  return { profiles, errors, fetched };
}
