import { z } from "zod";

const ColorSchema = z.string().regex(/^#[0-9a-fA-F]{3,8}$/, "Use a hex color like #3d6fc4.");
const HttpUrlSchema = z
  .string()
  .url()
  .refine((u) => /^https?:\/\//i.test(u), "Start the link with http:// or https://.");
const IdSchema = z.string().min(1).max(64);

export const GameSchema = z.object({
  id: IdSchema,
  name: z.string().min(1).max(80),
  icon: z.string().max(16).optional(),
  color: ColorSchema.optional(),
  // falls back to the scoring default
  points: z.number().nonnegative().max(1000).optional(),
  teamSize: z.number().int().positive().max(100).optional(),
});

export const TeamSchema = z.object({
  id: IdSchema,
  name: z.string().min(1).max(80),
  color: ColorSchema.optional(),
  logoUrl: HttpUrlSchema.optional(),
});

export const RosterEntrySchema = z.object({
  id: IdSchema,
  name: z.string().min(1).max(80),
  discordId: z.string().regex(/^\d{5,25}$/, "A Discord ID is all digits.").optional(),
  teamId: IdSchema,
});

export const ScheduleEntrySchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("match"),
    gameId: IdSchema,
    teamIds: z.tuple([IdSchema, IdSchema]),
    // overrides the game points
    points: z.number().nonnegative().max(1000).optional(),
    // team id -> player ids, per scheduled match
    lineup: z.record(IdSchema, z.array(IdSchema).max(100)).optional(),
  }),
  z.object({
    type: z.literal("break"),
    label: z.string().max(80).optional(),
    minutes: z.number().positive().optional(),
  }),
  z.object({ type: z.literal("custom"), label: z.string().min(1).max(80) }),
]);

export const ScoringSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("perMatchWin"), pointsPerWin: z.number().default(1) }),
  z.object({ type: z.literal("manual") }),
]);

export const AuthSchema = z.object({
  provider: z.enum(["discord", "roster-pick", "open"]).default("roster-pick"),
  adminDiscordIds: z.array(z.string()).default([]),
});

export const ThemeSchema = z
  .object({
    accent: ColorSchema.optional(),
    background: z.string().optional(),
    logoUrl: z.string().optional(),
    font: z.string().optional(),
  })
  .default({});

const BaseSchema = z.object({
  slug: z.string().regex(/^[a-z0-9-]+$/),
  name: z.string().min(1).max(120),
  subtitle: z.string().max(200).optional(),
  startsAt: z.string().datetime({ offset: true }),
  games: z.array(GameSchema).min(1).max(20),
  teams: z.array(TeamSchema).min(2).max(32),
  roster: z.array(RosterEntrySchema).max(500).default([]),
  schedule: z.array(ScheduleEntrySchema).max(300).default([]),
  scoring: ScoringSchema.default({ type: "perMatchWin", pointsPerWin: 1 }),
  auth: AuthSchema.default({}),
  theme: ThemeSchema,
});

type Checkable = Pick<z.infer<typeof BaseSchema>, "games" | "teams" | "roster" | "schedule">;

function check(cfg: Checkable, ctx: z.RefinementCtx) {
  const bad = (path: (string | number)[], message: string) => ctx.addIssue({ code: "custom", path, message });
  const dupes = (key: "games" | "teams" | "roster", label: string) => {
    const seen = new Set<string>();
    cfg[key].forEach((x, i) => {
      if (seen.has(x.id)) bad([key, i, "id"], `You have two ${label}s with the id "${x.id}".`);
      seen.add(x.id);
    });
  };
  dupes("games", "game");
  dupes("teams", "team");
  dupes("roster", "player");
  const discord = new Set<string>();
  cfg.roster.forEach((r, i) => {
    if (!r.discordId) return;
    if (discord.has(r.discordId)) bad(["roster", i, "discordId"], `You've used Discord ID ${r.discordId} for two different players.`);
    discord.add(r.discordId);
  });

  const games = new Set(cfg.games.map((g) => g.id));
  const teams = new Set(cfg.teams.map((t) => t.id));
  cfg.roster.forEach((r, i) => {
    if (!teams.has(r.teamId)) bad(["roster", i, "teamId"], `This player is on a team you haven't defined (${r.teamId}).`);
  });
  cfg.schedule.forEach((s, i) => {
    if (s.type !== "match") return;
    if (!games.has(s.gameId)) bad(["schedule", i, "gameId"], `This match uses a game you haven't defined (${s.gameId}).`);
    s.teamIds.forEach((t) => {
      if (!teams.has(t)) bad(["schedule", i, "teamIds"], `This match uses a team you haven't defined (${t}).`);
    });
    if (s.teamIds[0] === s.teamIds[1]) bad(["schedule", i, "teamIds"], "A team can't play itself. Pick two different teams.");

    const game = cfg.games.find((g) => g.id === s.gameId);
    const label = `Match ${cfg.schedule.slice(0, i + 1).filter((x) => x.type === "match").length} (${game?.name ?? s.gameId})`;
    for (const [teamId, ids] of Object.entries(s.lineup ?? {})) {
      const path = ["schedule", i, "lineup", teamId];
      const teamName = cfg.teams.find((t) => t.id === teamId)?.name ?? teamId;
      if (!s.teamIds.includes(teamId)) { bad(path, `${label}: ${teamName} isn't playing in this match, so it can't have a lineup here.`); continue; }
      const seen = new Set<string>();
      for (const id of ids) {
        const player = cfg.roster.find((r) => r.id === id);
        if (!player) bad(path, `${label}: you assigned a player who isn't on your roster (${id}).`);
        else if (player.teamId !== teamId) bad(path, `${label}: ${player.name} isn't on ${teamName}.`);
        if (seen.has(id)) bad(path, `${label}: you listed ${player?.name ?? id} twice.`);
        seen.add(id);
      }
      if (game?.teamSize && ids.length > game.teamSize)
        bad(path, `${label} plays ${game.teamSize} per team, but you've assigned ${ids.length} to ${teamName}.`);
    }
  });
}

export const TournamentConfigSchema = BaseSchema.superRefine(check);

// slug and auth stay in code/env so a bad edit cannot lock the admin out
export const EditableConfigSchema = BaseSchema.omit({ slug: true, auth: true }).superRefine(check);

export type TournamentConfig = z.infer<typeof TournamentConfigSchema>;
export type TournamentConfigInput = z.input<typeof TournamentConfigSchema>;
export type EditableConfig = z.infer<typeof EditableConfigSchema>;
export type ScheduleEntry = z.infer<typeof ScheduleEntrySchema>;
export type RosterEntry = z.infer<typeof RosterEntrySchema>;

export function defineTournament(input: TournamentConfigInput): TournamentConfig {
  return TournamentConfigSchema.parse(input);
}

export const editableOf = (cfg: TournamentConfig): EditableConfig => {
  const { slug: _slug, auth: _auth, ...rest } = cfg;
  return rest;
};

// slug and auth always come from the base
export const applyEditable = (base: TournamentConfig, edited: EditableConfig): TournamentConfig => ({
  ...base,
  ...edited,
});

// no discord ids, no admin list
export type PublicConfig = Omit<TournamentConfig, "roster" | "auth"> & {
  // avatarUrl is set only when discord is on and the picture was fetched
  roster: (Omit<RosterEntry, "discordId"> & { avatarUrl?: string })[];
  authProvider: TournamentConfig["auth"]["provider"];
};

export function publicConfig(
  cfg: TournamentConfig,
  // omit to show no avatars
  avatars: Record<string, { avatarUrl?: string }> = {},
): PublicConfig {
  const { roster, auth, ...rest } = cfg;
  return {
    ...rest,
    authProvider: auth.provider,
    roster: roster.map(({ discordId, ...r }) => ({ ...r, avatarUrl: discordId ? avatars[discordId]?.avatarUrl : undefined })),
  };
}

export function formatIssues(error: z.ZodError): string {
  const lines = error.issues.slice(0, 8).map((i) => `${i.path.join(".") || "config"}: ${i.message}`);
  if (error.issues.length > 8) lines.push(`…and ${error.issues.length - 8} more`);
  return lines.join("\n");
}
