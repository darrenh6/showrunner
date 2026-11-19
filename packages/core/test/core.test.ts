import { describe, expect, it } from "vitest";
import {
  allMatches, defineTournament, initialState, orderNoBackToBack, reduce, scores,
  validateRoundRobin, withBreakAfter,
} from "../src";

const base = {
  slug: "t", name: "T", startsAt: "2026-01-01T00:00:00Z",
  games: [{ id: "a", name: "A" }, { id: "b", name: "B" }, { id: "c", name: "C" }],
  teams: [{ id: "x", name: "X" }, { id: "y", name: "Y" }, { id: "z", name: "Z" }],
  roster: [{ id: "p1", name: "P1", teamId: "x" }],
};

describe("schedule", () => {
  it("generates a valid round robin", () => {
    const ordered = orderNoBackToBack(allMatches(["x", "y", "z"], ["a", "b", "c"]));
    expect(ordered).not.toBeNull();
    const schedule = withBreakAfter(ordered!, 5);
    const cfg = defineTournament({ ...base, schedule });
    expect(validateRoundRobin(cfg)).toEqual([]);
    expect(schedule).toHaveLength(10);
  });
});

describe("config", () => {
  it("rejects unknown teams and games", () => {
    expect(() =>
      defineTournament({ ...base, schedule: [{ type: "match", gameId: "nope", teamIds: ["x", "q"] }] }),
    ).toThrow();
  });
});

describe("reducer", () => {
  const cfg = defineTournament({
    ...base,
    schedule: [{ type: "match", gameId: "a", teamIds: ["x", "y"] }, { type: "break" }],
  });
  it("only lets players check in as themselves while open", () => {
    let s = initialState();
    expect(reduce(cfg, s, { type: "checkin", rosterId: "p1" }, { role: "player", rosterId: "p1" }).ok).toBe(false);
    s = { ...s, phase: "checkin" };
    expect(reduce(cfg, s, { type: "checkin", rosterId: "p1" }, { role: "player", rosterId: "other" }).ok).toBe(false);
    const r = reduce(cfg, s, { type: "checkin", rosterId: "p1" }, { role: "player", rosterId: "p1" });
    expect(r.ok && r.state.checkedIn["p1"]).toBeTruthy();
  });
  it("restricts control actions to admin and scores winners", () => {
    const s = initialState();
    expect(reduce(cfg, s, { type: "advance" }, { role: "player" }).ok).toBe(false);
    const r = reduce(cfg, s, { type: "setWinner", index: 0, teamId: "x" }, { role: "admin" });
    expect(r.ok && scores(cfg, r.state)).toEqual({ x: 1, y: 0, z: 0 });
  });
  it("finishes after the last entry", () => {
    const r = reduce(cfg, { ...initialState(), currentIndex: 1 }, { type: "advance" }, { role: "admin" });
    expect(r.ok && r.state.phase).toBe("done");
  });
});

describe("undoing and resetting check-ins", () => {
  const cfg = defineTournament({
    slug: "t", name: "T", startsAt: "2026-01-01T00:00:00Z",
    games: [{ id: "a", name: "A" }],
    teams: [{ id: "x", name: "X" }, { id: "y", name: "Y" }],
    roster: [{ id: "p1", name: "P1", teamId: "x" }, { id: "p2", name: "P2", teamId: "x" }, { id: "p3", name: "P3", teamId: "y" }],
  });
  const state = { ...initialState(), phase: "checkin" as const, checkedIn: { p1: 100, p2: 300, p3: 200 } };

  it("resets everyone at once", () => {
    const r = reduce(cfg, state, { type: "resetCheckins" }, { role: "admin" });
    expect(r.ok && r.state.checkedIn).toEqual({});
  });

  it("undoes only the most recent check-in, repeatedly", () => {
    const first = reduce(cfg, state, { type: "undoLastCheckin" }, { role: "admin" });
    expect(first.ok && first.state.checkedIn).toEqual({ p1: 100, p3: 200 }); // p2 was last
    const second = first.ok && reduce(cfg, first.state, { type: "undoLastCheckin" }, { role: "admin" });
    expect(second && second.ok && second.state.checkedIn).toEqual({ p1: 100 });
  });

  it("says so when there is nothing to undo", () => {
    const r = reduce(cfg, initialState(), { type: "undoLastCheckin" }, { role: "admin" });
    expect(r).toEqual({ ok: false, error: "Nobody is checked in." });
  });

  it("is admin only, even for a player who is checked in", () => {
    const player = { role: "player" as const, rosterId: "p1" };
    expect(reduce(cfg, state, { type: "resetCheckins" }, player).ok).toBe(false);
    expect(reduce(cfg, state, { type: "undoLastCheckin" }, player).ok).toBe(false);
    expect(reduce(cfg, state, { type: "resetCheckins" }, { role: "viewer" }).ok).toBe(false);
  });

  it("leaves the rest of the state alone", () => {
    const busy = { ...state, currentIndex: 0, winners: { 0: "x" }, manualScores: { x: 2 } };
    const r = reduce(cfg, busy, { type: "resetCheckins" }, { role: "admin" });
    expect(r.ok && { ...r.state, checkedIn: {} }).toEqual({ ...busy, checkedIn: {} });
  });
});

describe("resetting winners", () => {
  const cfg = defineTournament({
    slug: "t", name: "T", startsAt: "2026-01-01T00:00:00Z",
    games: [{ id: "a", name: "A" }],
    teams: [{ id: "x", name: "X" }, { id: "y", name: "Y" }],
    schedule: [
      { type: "match", gameId: "a", teamIds: ["x", "y"] },
      { type: "match", gameId: "a", teamIds: ["x", "y"] },
    ],
  });
  const played = { ...initialState(), phase: "schedule" as const, currentIndex: 1, winners: { 0: "x", 1: "y" }, checkedIn: { p: 1 }, manualScores: { x: 4 } };

  it("clears every winner and so every team's points", () => {
    expect(scores(cfg, played)).toEqual({ x: 1, y: 1 });
    const r = reduce(cfg, played, { type: "resetWinners" }, { role: "admin" });
    expect(r.ok && r.state.winners).toEqual({});
    expect(r.ok && scores(cfg, r.state)).toEqual({ x: 0, y: 0 });
  });

  it("changes nothing else: schedule position, phase, check-ins and hand-entered scores stay", () => {
    const r = reduce(cfg, played, { type: "resetWinners" }, { role: "admin" });
    expect(r.ok && { ...r.state, winners: {} }).toEqual({ ...played, winners: {} });
  });

  it("is fine to press with nothing to reset", () => {
    expect(reduce(cfg, initialState(), { type: "resetWinners" }, { role: "admin" }).ok).toBe(true);
  });

  it("is admin only", () => {
    expect(reduce(cfg, played, { type: "resetWinners" }, { role: "player", rosterId: "p" }).ok).toBe(false);
    expect(reduce(cfg, played, { type: "resetWinners" }, { role: "viewer" }).ok).toBe(false);
  });

  it("clearing one winner still works and leaves the others", () => {
    const r = reduce(cfg, played, { type: "setWinner", index: 0, teamId: null }, { role: "admin" });
    expect(r.ok && r.state.winners).toEqual({ 1: "y" });
  });
});
