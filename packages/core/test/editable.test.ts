import { describe, expect, it } from "vitest";
import {
  EditableConfigSchema, applyEditable, defineTournament, editableOf, formatIssues, initialState,
  parseRosterText, publicConfig, reconcileState, slugify,
} from "../src";

const base = defineTournament({
  slug: "t", name: "T", startsAt: "2026-01-01T00:00:00Z",
  games: [{ id: "a", name: "A" }],
  teams: [{ id: "x", name: "Team X" }, { id: "y", name: "Team Y" }],
  roster: [{ id: "p1", name: "P1", teamId: "x", discordId: "12345678" }],
  schedule: [{ type: "match", gameId: "a", teamIds: ["x", "y"] }, { type: "break" }],
  auth: { provider: "discord", adminDiscordIds: ["999"] },
});

describe("editable config", () => {
  it("round-trips and keeps slug and auth from the base", () => {
    const edited = EditableConfigSchema.parse({ ...editableOf(base), name: "Renamed", slug: "hacked", auth: { provider: "open" } });
    const merged = applyEditable(base, edited);
    expect(merged.name).toBe("Renamed");
    expect(merged.slug).toBe("t");
    expect(merged.auth.adminDiscordIds).toEqual(["999"]);
  });

  it("rejects duplicate ids, bad colors, bad urls and dangling references", () => {
    const e = editableOf(base);
    const fails = (patch: object) => EditableConfigSchema.safeParse({ ...e, ...patch }).success === false;
    expect(fails({ teams: [...e.teams, { id: "x", name: "Dup" }] })).toBe(true);
    expect(fails({ teams: [{ id: "x", name: "X", color: "red" }, { id: "y", name: "Y" }] })).toBe(true);
    expect(fails({ roster: [{ id: "p1", name: "P", teamId: "nope" }] })).toBe(true);
    expect(fails({ roster: [{ id: "a", name: "A", teamId: "x", discordId: "123456" }, { id: "b", name: "B", teamId: "x", discordId: "123456" }] })).toBe(true);
    expect(fails({ schedule: [{ type: "match", gameId: "zzz", teamIds: ["x", "y"] }] })).toBe(true);
    expect(fails({ startsAt: "tomorrow" })).toBe(true);
  });

  it("formats errors readably", () => {
    const r = EditableConfigSchema.safeParse({ ...editableOf(base), teams: [{ id: "x", name: "X" }] });
    expect(r.success).toBe(false);
    if (!r.success) expect(formatIssues(r.error)).toContain("teams");
  });

  it("hides Discord ids and auth from the public view", () => {
    const pub = publicConfig(base);
    expect(JSON.stringify(pub)).not.toContain("12345678");
    expect(JSON.stringify(pub)).not.toContain("999");
    expect(pub.authProvider).toBe("discord");
  });
});

describe("reconcileState", () => {
  it("drops check-ins, winners and scores that no longer point at anything", () => {
    const s = { ...initialState(), currentIndex: 9, checkedIn: { p1: 1, gone: 2 }, winners: { 0: "x", 1: "x", 5: "y" }, manualScores: { x: 3, gone: 1 } };
    const r = reconcileState(base, s);
    expect(r.checkedIn).toEqual({ p1: 1 });
    expect(r.winners).toEqual({ 0: "x" }); // 1 is a break, 5 is out of range
    expect(r.manualScores).toEqual({ x: 3 });
    expect(r.currentIndex).toBe(1);
    expect(reconcileState(base, { ...s, winners: { 0: "z" } }).winners).toEqual({});
  });
});

describe("roster import", () => {
  const teams = [{ id: "team-a", name: "Team A" }, { id: "team-b", name: "Team B" }];
  it("parses lines, matches teams by id or name, and makes unique ids", () => {
    const { rows, errors } = parseRosterText(
      "name,team,discord\nPat, A, 123456789012\npat\tteam b\nRiley, a",
      teams, ["pat"],
    );
    expect(errors).toEqual([]);
    expect(rows.map((r) => [r.id, r.teamId])).toEqual([["pat-2", "team-a"], ["pat-3", "team-b"], ["riley", "team-a"]]);
    expect(rows[0]!.discordId).toBe("123456789012");
  });
  it("reports bad lines without dropping good ones", () => {
    const { rows, errors } = parseRosterText("a, nope\nb, team-a, abc\nc, team-a", teams, []);
    expect(rows.map((r) => r.name)).toEqual(["c"]);
    expect(errors).toHaveLength(2);
  });
  it("without a Discord column, only name and team are read", () => {
    const { rows, errors } = parseRosterText("a, team-a, 123456789012", teams, [], { discord: false });
    expect(errors).toEqual([]);
    expect(rows[0]).toEqual({ id: "a", name: "a", teamId: "team-a" });
  });
  it("slugifies", () => expect(slugify("Sam O'Neil!")).toBe("sam-o-neil"));
});

import { discordAvatarUrl, winPoints, scores } from "../src";

describe("points", () => {
  const cfg = defineTournament({
    slug: "t", name: "T", startsAt: "2026-01-01T00:00:00Z",
    games: [{ id: "a", name: "A", points: 3 }, { id: "b", name: "B" }],
    teams: [{ id: "x", name: "X" }, { id: "y", name: "Y" }],
    schedule: [
      { type: "match", gameId: "a", teamIds: ["x", "y"] },            // game points: 3
      { type: "match", gameId: "b", teamIds: ["x", "y"] },            // default: 2
      { type: "match", gameId: "a", teamIds: ["x", "y"], points: 10 }, // match override
      { type: "break" },
    ],
    scoring: { type: "perMatchWin", pointsPerWin: 2 },
  });

  it("uses match points, then game points, then the default", () => {
    expect([0, 1, 2, 3].map((i) => winPoints(cfg, i))).toEqual([3, 2, 10, 0]);
  });

  it("adds up weighted wins on the scoreboard", () => {
    const s = { ...initialState(), winners: { 0: "x", 1: "y", 2: "x" } };
    expect(scores(cfg, s)).toEqual({ x: 13, y: 2 });
  });

  it("rejects negative points and non-link team logos", () => {
    const e = editableOf(cfg);
    expect(EditableConfigSchema.safeParse({ ...e, games: [{ id: "a", name: "A", points: -1 }] }).success).toBe(false);
    expect(EditableConfigSchema.safeParse({ ...e, teams: [{ id: "x", name: "X", logoUrl: "javascript:1" }, e.teams[1]] }).success).toBe(false);
  });
});

describe("avatars", () => {
  it("builds Discord avatar links, with a default for people without one", () => {
    expect(discordAvatarUrl("123456789012345678", "abc")).toBe("https://cdn.discordapp.com/avatars/123456789012345678/abc.png?size=128");
    expect(discordAvatarUrl("123456789012345678")).toMatch(/embed\/avatars\/[0-5]\.png$/);
  });

  it("shows Discord pictures in the public config only when given profiles", () => {
    const cfg = defineTournament({
      slug: "t", name: "T", startsAt: "2026-01-01T00:00:00Z",
      games: [{ id: "a", name: "A" }], teams: [{ id: "x", name: "X" }, { id: "y", name: "Y" }],
      roster: [
        { id: "p1", name: "P1", teamId: "x", discordId: "11111" },
        { id: "p2", name: "P2", teamId: "x" },
      ],
    });
    const withPics = publicConfig(cfg, { "11111": { avatarUrl: "https://cdn.test/1.png" } });
    expect(withPics.roster.map((r) => r.avatarUrl)).toEqual(["https://cdn.test/1.png", undefined]);
    expect(publicConfig(cfg).roster.map((r) => r.avatarUrl)).toEqual([undefined, undefined]);
    expect(JSON.stringify(withPics)).not.toContain("11111\"");
  });
});

import { autoAssignLineups, matchLineupIds, matchLineupPlayers, unassignedPlayers } from "../src";

describe("lineups per scheduled match", () => {
  const players = (team: string, n: number) => Array.from({ length: n }, (_, i) => ({ id: `${team}${i + 1}`, name: `${team}${i + 1}`, teamId: team }));
  const m = (gameId: string, a: string, b: string, extra: object = {}) => ({ type: "match" as const, gameId, teamIds: [a, b] as [string, string], ...extra });
  const base = {
    slug: "t", name: "T", startsAt: "2026-01-01T00:00:00Z",
    games: [{ id: "lol", name: "League", teamSize: 5 }, { id: "val", name: "Valorant", teamSize: 5 }],
    teams: [{ id: "x", name: "Team X" }, { id: "y", name: "Team Y" }],
    roster: [...players("x", 8), ...players("y", 5)],
    // league twice: each run gets its own lineup
    schedule: [m("lol", "x", "y"), m("val", "x", "y"), { type: "break" as const }, m("lol", "x", "y")],
  };
  const cfg = defineTournament(base);

  it("lets two runs of the same game have different lineups", () => {
    const first = ["x1", "x2", "x3", "x4", "x5"];
    const second = ["x4", "x5", "x6", "x7", "x8"];
    const c = defineTournament({
      ...base,
      schedule: [m("lol", "x", "y", { lineup: { x: first } }), m("val", "x", "y"), { type: "break" }, m("lol", "x", "y", { lineup: { x: second } })],
    });
    expect(matchLineupIds(c, 0, "x")).toEqual(first);
    expect(matchLineupIds(c, 3, "x")).toEqual(second);
    expect(matchLineupPlayers(c, 3, "x").map((p) => p.id)).toEqual(second);
  });

  it("keeps a match's lineup with the match when the schedule is reordered", () => {
    const c = defineTournament({ ...base, schedule: [m("lol", "x", "y", { lineup: { x: ["x1"] } }), m("lol", "x", "y", { lineup: { x: ["x2"] } })] });
    const swapped = [c.schedule[1]!, c.schedule[0]!];
    expect(matchLineupIds({ ...c, schedule: swapped }, 0, "x")).toEqual(["x2"]);
    expect(matchLineupIds({ ...c, schedule: swapped }, 1, "x")).toEqual(["x1"]);
  });

  it("returns nobody for a match with no lineup, and for entries that are not matches", () => {
    const c = defineTournament({ ...base, schedule: [m("lol", "x", "y", { lineup: { x: ["x3"] } }), m("lol", "x", "y")] });
    expect(matchLineupIds(c, 0, "x")).toEqual(["x3"]);
    expect(matchLineupIds(c, 1, "x")).toEqual([]);
    expect(matchLineupIds(c, 5, "x")).toEqual([]); // not a match
  });

  it("auto-assigns so each team's players play a similar amount and everyone plays", () => {
    const filled = autoAssignLineups(cfg);
    const c = defineTournament({ ...base, schedule: filled });
    for (const i of [0, 1, 3]) {
      expect(matchLineupIds(c, i, "x")).toHaveLength(5);
      expect(matchLineupIds(c, i, "y")).toHaveLength(5);  // exactly 5, so all of them
    }
    expect(unassignedPlayers(c)).toEqual([]);
    const counts = c.roster.filter((r) => r.teamId === "x").map((r) => [0, 1, 3].filter((i) => matchLineupIds(c, i, "x").includes(r.id)).length);
    expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(1);
    // the two League runs are not forced to match
    expect(matchLineupIds(c, 0, "x")).not.toEqual(matchLineupIds(c, 3, "x"));
  });

  it("is deterministic, leaves breaks alone, and produces a config that validates", () => {
    expect(autoAssignLineups(cfg)).toEqual(autoAssignLineups(cfg));
    expect(autoAssignLineups(cfg)[2]).toEqual({ type: "break" });
    expect(() => defineTournament({ ...base, schedule: autoAssignLineups(cfg) })).not.toThrow();
  });

  it("lists players who are in no match", () => {
    const c = defineTournament({ ...base, schedule: [m("lol", "x", "y", { lineup: { x: ["x1", "x2"] } })] });
    expect(unassignedPlayers(c).map((p) => p.id)).toEqual(["x3", "x4", "x5", "x6", "x7", "x8", "y1", "y2", "y3", "y4", "y5"]);
  });

  it("rejects too many players, the wrong team, strangers, duplicates, and a team that is not in the match", () => {
    const bad = (lineup: object) =>
      EditableConfigSchema.safeParse({ ...editableOf(cfg), schedule: [m("lol", "x", "y", { lineup }), ...cfg.schedule.slice(1)] }).success === false;
    expect(bad({ x: ["x1", "x2", "x3", "x4", "x5", "x6"] })).toBe(true); // 6 > 5
    expect(bad({ x: ["y1"] })).toBe(true);          // y1 is on team y
    expect(bad({ x: ["ghost"] })).toBe(true);
    expect(bad({ x: ["x1", "x1"] })).toBe(true);
    expect(bad({ z: ["x1"] })).toBe(true);          // team z is not in this match
    expect(bad({ x: ["x1", "x2", "x3", "x4", "x5"], y: ["y1"] })).toBe(false);
  });

  it("explains an over-full lineup in plain words, naming the match", () => {
    const r = EditableConfigSchema.safeParse({
      ...editableOf(cfg),
      schedule: [m("lol", "x", "y", { lineup: { x: ["x1", "x2", "x3", "x4", "x5", "x6"] } }), ...cfg.schedule.slice(1)],
    });
    expect(!r.success && formatIssues(r.error)).toContain("Match 1 (League) plays 5 per team, but you've assigned 6 to Team X.");
  });

});
