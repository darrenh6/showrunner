import type { Actor, TournamentConfig } from "@showrunner/core";
import { getSessionUser } from "./discord";
import { safeEqual } from "./session";

export interface Env {
  EVENT_ROOM: DurableObjectNamespace;
  ADMIN_KEY?: string;
  DISCORD_CLIENT_ID?: string;
  DISCORD_CLIENT_SECRET?: string;
  // signs cookies
  SESSION_SECRET?: string;
  // defaults to the request origin
  PUBLIC_URL?: string;
  // dev override for every event
  AUTH_PROVIDER?: string;
  DISCORD_BOT_TOKEN?: string;
  SITE_PASSWORD?: string;
  // "off" skips the password, dev only
  SITE_GATE?: string;
  // "" serves from the root
  BASE_PATH?: string;
  ASSETS: Fetcher;
  LOGIN_LIMITER: DurableObjectNamespace;
}

// who is calling
// ?key= matching ADMIN_KEY is always admin
// discord provider: session cookie decides. roster id is a player, adminDiscordIds is admin
// ?player= is trusted only for roster-pick and open
export async function resolveActor(env: Env, cfg: TournamentConfig, request: Request): Promise<Actor> {
  const url = new URL(request.url);
  const key = url.searchParams.get("key");
  if (key && env.ADMIN_KEY && safeEqual(key, env.ADMIN_KEY)) return { role: "admin" };

  if (cfg.auth.provider === "discord") {
    const user = await getSessionUser(env, request);
    if (!user) return { role: "viewer" };
    const rosterId = cfg.roster.find((r) => r.discordId === user.id)?.id;
    if (cfg.auth.adminDiscordIds.includes(user.id)) return { role: "admin", rosterId };
    return rosterId ? { role: "player", rosterId } : { role: "viewer" };
  }

  const player = url.searchParams.get("player");
  if (player && cfg.roster.some((r) => r.id === player)) return { role: "player", rosterId: player };
  return { role: "viewer" };
}
