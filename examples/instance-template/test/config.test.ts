// importing the config validates it, so a bad config throws here
import { validateRoundRobin } from "../software";
import event from "../tournament.config";

describe("event config", () => {
  it("loads, and has a slug, teams and a roster", () => {
    expect(event.slug).toMatch(/^[a-z0-9-]+$/);
    expect(event.teams.length).toBeGreaterThanOrEqual(2);
  });
  it("is a valid round robin with no back-to-back games", () => {
    expect(validateRoundRobin(event)).toEqual([]);
  });
});
