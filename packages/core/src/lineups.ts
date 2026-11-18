import type { ScheduleEntry, TournamentConfig } from "./config";

type Person = { id: string; teamId: string };
type LineupSource = Pick<TournamentConfig, "schedule">;

export function matchLineupIds(cfg: LineupSource, index: number, teamId: string): string[] {
  const e = cfg.schedule[index];
  if (!e || e.type !== "match") return [];
  return e.lineup?.[teamId] ?? [];
}

export function matchLineupPlayers<R extends Person>(cfg: LineupSource & { roster: R[] }, index: number, teamId: string): R[] {
  const ids = new Set(matchLineupIds(cfg, index, teamId));
  return cfg.roster.filter((r) => r.teamId === teamId && ids.has(r.id));
}

export function unassignedPlayers<R extends Person>(cfg: LineupSource & { roster: R[] }): R[] {
  const used = new Set<string>();
  cfg.schedule.forEach((e, i) => {
    if (e.type === "match") for (const t of e.teamIds) for (const id of matchLineupIds(cfg, i, t)) used.add(id);
  });
  return cfg.roster.filter((r) => !used.has(r.id));
}

// spreads each team's players over its matches so play time is even. deterministic
// no teamSize means the whole team plays
export function autoAssignLineups(cfg: Pick<TournamentConfig, "games" | "roster" | "schedule">): ScheduleEntry[] {
  const played = new Map<string, number>();
  return cfg.schedule.map((entry) => {
    if (entry.type !== "match") return entry;
    const size = cfg.games.find((g) => g.id === entry.gameId)?.teamSize;
    const lineup: Record<string, string[]> = {};
    for (const teamId of entry.teamIds) {
      const players = cfg.roster.filter((r) => r.teamId === teamId);
      const picked = [...players]
        .sort((a, b) => (played.get(a.id) ?? 0) - (played.get(b.id) ?? 0) || players.indexOf(a) - players.indexOf(b))
        .slice(0, size ?? players.length);
      for (const p of picked) played.set(p.id, (played.get(p.id) ?? 0) + 1);
      lineup[teamId] = players.filter((p) => picked.includes(p)).map((p) => p.id);
    }
    return { ...entry, lineup };
  });
}
