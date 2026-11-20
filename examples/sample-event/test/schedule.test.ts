import { describe, expect, it } from "vitest";
import { validateRoundRobin } from "@showrunner/core";
import cfg from "../tournament.config";

describe("sample event", () => {
  it("is a valid round robin with no back-to-back games", () => {
    expect(validateRoundRobin(cfg)).toEqual([]);
  });
  it("has 9 matches and a break after match 5", () => {
    expect(cfg.schedule.filter((s) => s.type === "match")).toHaveLength(9);
    expect(cfg.schedule[5]?.type).toBe("break");
  });
  it("has eight placeholder players on each team, and nothing personal in it", () => {
    expect(cfg.roster).toHaveLength(24);
    expect(cfg.roster.every((p) => /^Player [ABC]\d$/.test(p.name) && !p.discordId)).toBe(true);
    expect(cfg.auth.adminDiscordIds).toEqual([]);
  });
});
