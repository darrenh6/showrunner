import type { ScheduleEntry, TournamentConfig } from "./config";

type Match = Extract<ScheduleEntry, { type: "match" }>;

export function allMatches(
  teamIds: string[],
  gameIds: string[],
): Match[] {
  const out: Match[] = [];
  for (const gameId of gameIds)
    for (let i = 0; i < teamIds.length; i++)
      for (let j = i + 1; j < teamIds.length; j++)
        out.push({ type: "match", gameId, teamIds: [teamIds[i]!, teamIds[j]!] });
  return out;
}

// backtracking, deterministic. no game back to back, then fewest team repeats
export function orderNoBackToBack(matches: Match[]): Match[] | null {
  const used = new Array(matches.length).fill(false);
  const result: Match[] = [];
  const score = (m: Match, prev?: Match) =>
    prev ? m.teamIds.filter((t) => prev.teamIds.includes(t)).length : 0;
  function go(): boolean {
    if (result.length === matches.length) return true;
    const prev = result[result.length - 1];
    const candidates = matches
      .map((m, i) => ({ m, i }))
      .filter(({ m, i }) => !used[i] && m.gameId !== prev?.gameId)
      .sort((a, b) => score(a.m, prev) - score(b.m, prev) || a.i - b.i);
    for (const { m, i } of candidates) {
      used[i] = true;
      result.push(m);
      if (go()) return true;
      result.pop();
      used[i] = false;
    }
    return false;
  }
  return go() ? result : null;
}

export function withBreakAfter(
  matches: ScheduleEntry[],
  afterMatch: number,
  label = "Break",
): ScheduleEntry[] {
  return [...matches.slice(0, afterMatch), { type: "break", label }, ...matches.slice(afterMatch)];
}

export interface ScheduleIssue {
  index?: number;
  message: string;
}

export function validateRoundRobin(
  cfg: Pick<TournamentConfig, "games" | "teams" | "schedule">,
): ScheduleIssue[] {
  const issues: ScheduleIssue[] = [];
  const matches = cfg.schedule.filter((s): s is Match => s.type === "match");
  const seen = new Map<string, number>();
  for (const m of matches) {
    const key = `${m.gameId}:${[...m.teamIds].sort().join("-")}`;
    seen.set(key, (seen.get(key) ?? 0) + 1);
  }
  for (const g of cfg.games)
    for (let i = 0; i < cfg.teams.length; i++)
      for (let j = i + 1; j < cfg.teams.length; j++) {
        const key = `${g.id}:${[cfg.teams[i]!.id, cfg.teams[j]!.id].sort().join("-")}`;
        const n = seen.get(key) ?? 0;
        if (n !== 1) issues.push({ message: `${key} played ${n} times, expected 1` });
      }
  let prevGame: string | undefined;
  cfg.schedule.forEach((s, index) => {
    if (s.type !== "match") return;
    if (s.gameId === prevGame) issues.push({ index, message: `game ${s.gameId} is back to back` });
    prevGame = s.gameId;
  });
  return issues;
}
