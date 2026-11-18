import type { TournamentConfig } from "./config";
import { winPoints } from "./scoring";

export type Phase = "countdown" | "checkin" | "schedule" | "done";

export interface RoomState {
  phase: Phase;
  checkedIn: Record<string, number>;  // roster id -> time
  currentIndex: number;
  // team id per schedule index
  winners: Record<number, string>;
  manualScores: Record<string, number>;
}

export type Role = "admin" | "player" | "viewer";
export interface Actor {
  role: Role;
  rosterId?: string;
}

export type Action =
  | { type: "checkin"; rosterId: string }
  | { type: "uncheckin"; rosterId: string }
  | { type: "resetCheckins" }
  | { type: "undoLastCheckin" }
  | { type: "setPhase"; phase: Phase }
  | { type: "goto"; index: number }
  | { type: "advance" }
  | { type: "back" }
  | { type: "setWinner"; index: number; teamId: string | null }
  | { type: "resetWinners" }
  | { type: "setManualScore"; teamId: string; score: number };

export type Result =
  | { ok: true; state: RoomState }
  | { ok: false; error: string };

export function initialState(): RoomState {
  return { phase: "countdown", checkedIn: {}, currentIndex: 0, winners: {}, manualScores: {} };
}

const err = (error: string): Result => ({ ok: false, error });

export function reduce(
  cfg: TournamentConfig,
  state: RoomState,
  action: Action,
  actor: Actor,
  now = Date.now(),
): Result {
  const isAdmin = actor.role === "admin";
  const last = cfg.schedule.length - 1;
  switch (action.type) {
    case "checkin":
    case "uncheckin": {
      if (!cfg.roster.some((r) => r.id === action.rosterId)) return err("That player isn't on the roster.");
      if (!isAdmin && actor.rosterId !== action.rosterId) return err("You can only check in as yourself.");
      if (state.phase !== "checkin" && !isAdmin) return err("Check-in isn't open right now.");
      const checkedIn = { ...state.checkedIn };
      if (action.type === "checkin") checkedIn[action.rosterId] = now;
      else delete checkedIn[action.rosterId];
      return { ok: true, state: { ...state, checkedIn } };
    }
    case "resetCheckins":
      if (!isAdmin) return err("Only an admin can do that.");
      return { ok: true, state: { ...state, checkedIn: {} } };
    case "undoLastCheckin": {
      if (!isAdmin) return err("Only an admin can do that.");
      const latest = Object.entries(state.checkedIn).sort((a, b) => b[1] - a[1])[0];
      if (!latest) return err("Nobody is checked in.");
      const checkedIn = { ...state.checkedIn };
      delete checkedIn[latest[0]];
      return { ok: true, state: { ...state, checkedIn } };
    }
    case "setPhase":
      if (!isAdmin) return err("Only an admin can do that.");
      return { ok: true, state: { ...state, phase: action.phase } };
    case "goto":
      if (!isAdmin) return err("Only an admin can do that.");
      if (action.index < 0 || action.index > last) return err("That schedule entry doesn't exist.");
      return { ok: true, state: { ...state, currentIndex: action.index } };
    case "advance":
      if (!isAdmin) return err("Only an admin can do that.");
      if (state.currentIndex >= last) return { ok: true, state: { ...state, phase: "done" } };
      return { ok: true, state: { ...state, currentIndex: state.currentIndex + 1 } };
    case "back":
      if (!isAdmin) return err("Only an admin can do that.");
      return { ok: true, state: { ...state, currentIndex: Math.max(0, state.currentIndex - 1) } };
    case "setWinner": {
      if (!isAdmin) return err("Only an admin can do that.");
      const entry = cfg.schedule[action.index];
      if (!entry || entry.type !== "match") return err("That entry isn't a match, so it has no winner.");
      const winners = { ...state.winners };
      if (action.teamId === null) delete winners[action.index];
      else if (!entry.teamIds.includes(action.teamId)) return err("That team isn't playing in this match.");
      else winners[action.index] = action.teamId;
      return { ok: true, state: { ...state, winners } };
    }
    case "resetWinners":
      if (!isAdmin) return err("Only an admin can do that.");
      return { ok: true, state: { ...state, winners: {} } };
    case "setManualScore":
      if (!isAdmin) return err("Only an admin can do that.");
      if (!cfg.teams.some((t) => t.id === action.teamId)) return err("That team doesn't exist.");
      return {
        ok: true,
        state: { ...state, manualScores: { ...state.manualScores, [action.teamId]: action.score } },
      };
  }
}

export function scores(cfg: TournamentConfig, state: RoomState): Record<string, number> {
  const out: Record<string, number> = Object.fromEntries(cfg.teams.map((t) => [t.id, 0]));
  if (cfg.scoring.type === "manual") return { ...out, ...state.manualScores };
  for (const [index, teamId] of Object.entries(state.winners))
    out[teamId] = (out[teamId] ?? 0) + winPoints(cfg, Number(index));
  return out;
}

// drop check-ins and winners that no longer match the config
export function reconcileState(cfg: TournamentConfig, state: RoomState): RoomState {
  const rosterIds = new Set(cfg.roster.map((r) => r.id));
  const teamIds = new Set(cfg.teams.map((t) => t.id));
  const checkedIn = Object.fromEntries(Object.entries(state.checkedIn).filter(([id]) => rosterIds.has(id)));
  const manualScores = Object.fromEntries(Object.entries(state.manualScores).filter(([id]) => teamIds.has(id)));
  const winners: Record<number, string> = {};
  for (const [k, teamId] of Object.entries(state.winners)) {
    const entry = cfg.schedule[Number(k)];
    if (entry?.type === "match" && entry.teamIds.includes(teamId)) winners[Number(k)] = teamId;
  }
  const currentIndex = Math.min(state.currentIndex, Math.max(0, cfg.schedule.length - 1));
  return { ...state, checkedIn, manualScores, winners, currentIndex };
}
