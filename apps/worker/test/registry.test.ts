import { describe, expect, it } from "vitest";
import { defineTournament } from "@showrunner/core";
import { effectiveConfig, registerTournaments, tournaments } from "../src/tournaments";

const make = (slug: string, name = slug) =>
  defineTournament({
    slug, name, startsAt: "2030-01-01T00:00:00Z",
    games: [{ id: "g", name: "G" }],
    teams: [{ id: "a", name: "A" }, { id: "b", name: "B" }],
    auth: { provider: "discord", adminDiscordIds: [] },
  });

describe("event registry", () => {
  it("starts with no built-in event", () => {
    expect(Object.keys(tournaments)).toEqual([]);
  });

  it("serves exactly the events that were registered, by slug", () => {
    registerTournaments([make("one"), make("two")]);
    expect(Object.keys(tournaments).sort()).toEqual(["one", "two"]);
    expect(effectiveConfig({}, "one")?.name).toBe("one");
    expect(effectiveConfig({}, "missing")).toBeUndefined();
  });

  it("replaces an event registered again under the same slug", () => {
    registerTournaments([make("one", "Renamed")]);
    expect(effectiveConfig({}, "one")?.name).toBe("Renamed");
  });

  it("applies the local-development sign-in override only when it is a known value", () => {
    expect(effectiveConfig({ AUTH_PROVIDER: "roster-pick" }, "one")?.auth.provider).toBe("roster-pick");
    expect(effectiveConfig({ AUTH_PROVIDER: "nonsense" }, "one")?.auth.provider).toBe("discord");
  });
});
