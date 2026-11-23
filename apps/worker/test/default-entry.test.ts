import { describe, expect, it } from "vitest";
import { tournaments } from "../src/tournaments";

describe("the software's default entry", () => {
  it("serves only the made-up sample event, with nothing personal in it", async () => {
    await import("../src/index");  // registers the sample like worker startup
    expect(Object.keys(tournaments)).toEqual(["sample-event"]);
    const text = JSON.stringify(tournaments["sample-event"]);
    expect(text).not.toMatch(/\d{15,}/);  // no discord ids
    expect(text).toMatch(/Team A/);
    expect(tournaments["sample-event"]!.roster.every((p) => /^Player [ABC]\d$/.test(p.name))).toBe(true);
  });
});
