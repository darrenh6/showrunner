import type { TournamentConfig } from "./config";

type Scorable = Pick<TournamentConfig, "games" | "schedule" | "scoring">;

// match points, else game points, else scoring default
export function winPoints(cfg: Scorable, index: number): number {
  const entry = cfg.schedule[index];
  if (!entry || entry.type !== "match") return 0;
  const game = cfg.games.find((g) => g.id === entry.gameId);
  const fallback = cfg.scoring.type === "perMatchWin" ? cfg.scoring.pointsPerWin : 1;
  return entry.points ?? game?.points ?? fallback;
}
