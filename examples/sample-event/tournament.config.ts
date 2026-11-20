import { defineTournament } from "@showrunner/core";

// made-up event for trying the software. copy examples/instance-template for a real one

const match = (gameId: string, a: string, b: string) => ({
  type: "match" as const,
  gameId,
  teamIds: [a, b] as [string, string],
});

const players = (letter: string) =>
  Array.from({ length: 8 }, (_, i) => ({
    id: `${letter.toLowerCase()}${i + 1}`,
    name: `Player ${letter}${i + 1}`,
    teamId: `team-${letter.toLowerCase()}`,
  }));

export default defineTournament({
  slug: "sample-event",
  name: "Sample Tournament",
  subtitle: "Sample Event",
  startsAt: "2030-01-01T18:00:00Z",
  games: [
    { id: "game-1", name: "Game 1", teamSize: 5 },
    { id: "game-2", name: "Game 2", teamSize: 5 },
    { id: "game-3", name: "Game 3", teamSize: 5 },
  ],
  teams: [
    { id: "team-a", name: "Team A" },
    { id: "team-b", name: "Team B" },
    { id: "team-c", name: "Team C" },
  ],
  roster: [...players("A"), ...players("B"), ...players("C")],
  schedule: [
    match("game-1", "team-a", "team-b"),
    match("game-2", "team-b", "team-c"),
    match("game-3", "team-c", "team-a"),
    match("game-2", "team-a", "team-b"),
    match("game-3", "team-b", "team-c"),
    { type: "break", label: "Break" },
    match("game-1", "team-c", "team-a"),
    match("game-3", "team-a", "team-b"),
    match("game-1", "team-b", "team-c"),
    match("game-2", "team-c", "team-a"),
  ],
  scoring: { type: "perMatchWin", pointsPerWin: 1 },
  // roster-pick: players click their own name. discord: needs a discordId per player and adminDiscordIds
  auth: { provider: "roster-pick", adminDiscordIds: [] },
  theme: { accent: "#3d6fc4" },
});
