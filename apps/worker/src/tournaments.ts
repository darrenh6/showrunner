import type { TournamentConfig } from "@showrunner/core";
import type { Env } from "./auth";

// slug -> config. empty until an entry file calls registerTournaments (docs/instances.md)
export const tournaments: Record<string, TournamentConfig> = {};

export function registerTournaments(list: TournamentConfig[]): void {
  for (const t of list) tournaments[t.slug] = t;
}

const providers = ["discord", "roster-pick", "open"] as const;

// applies the AUTH_PROVIDER dev override
export function effectiveConfig(env: Pick<Env, "AUTH_PROVIDER">, slug: string): TournamentConfig | undefined {
  const cfg = tournaments[slug];
  const override = providers.find((p) => p === env.AUTH_PROVIDER);
  return cfg && override ? { ...cfg, auth: { ...cfg.auth, provider: override } } : cfg;
}

// true: discord sign-in. false: click-your-name, discord features off. null: follow the config
export function applyAuthMode(cfg: TournamentConfig, requireDiscord: boolean | null | undefined): TournamentConfig {
  if (requireDiscord === true) return { ...cfg, auth: { ...cfg.auth, provider: "discord" } };
  if (requireDiscord === false) return { ...cfg, auth: { ...cfg.auth, provider: "roster-pick" } };
  return cfg;
}

// null if the switch can flip. blocks changes that would lock people out
export function authModeProblem(
  env: Pick<Env, "DISCORD_CLIENT_ID" | "DISCORD_CLIENT_SECRET" | "SESSION_SECRET" | "ADMIN_KEY">,
  value: boolean | null,
): string | null {
  if (value === true && !(env.DISCORD_CLIENT_ID && env.DISCORD_CLIENT_SECRET && env.SESSION_SECRET))
    return "Discord sign-in isn't set up on the server yet, so no one, you included, could check in. Add the Discord secrets first.";
  if (value === false && !env.ADMIN_KEY)
    return "Set an ADMIN_KEY before you turn this off: without Discord, the admin key is how you get back into this page.";
  return null;
}
