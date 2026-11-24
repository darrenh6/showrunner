// run against `pnpm --filter @showrunner/worker dev`
// with the site password on: COOKIE="sr_gate=..." node scripts/smoke.mjs
const base = process.env.BASE ?? "ws://localhost:8787";
const slug = "sample-event";
const P = process.env.BASE_PATH ?? "/live";
const headers = process.env.COOKIE ? { cookie: process.env.COOKIE } : undefined;
const open = (qs) =>
  new Promise((res, rej) => {
    const ws = new WebSocket(`${base}${P}/t/${slug}/ws?${qs}`, { headers });
    const msgs = [];
    ws.onmessage = (e) => msgs.push(JSON.parse(e.data));
    ws.onopen = () => res({ ws, msgs });
    ws.onerror = rej;
  });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("ok:", m); };

const admin = await open("key=dev-admin-key");
const viewer = await open("");
await wait(300);
assert(admin.msgs[0]?.you.role === "admin", "admin recognised");
assert(viewer.msgs[0]?.you.role === "viewer", "viewer recognised");

viewer.ws.send(JSON.stringify({ type: "advance" }));
await wait(300);
assert(viewer.msgs.at(-1)?.type === "error", "viewer cannot advance");

admin.ws.send(JSON.stringify({ type: "setPhase", phase: "schedule" }));
admin.ws.send(JSON.stringify({ type: "advance" }));
await wait(400);
const v = viewer.msgs.at(-1);
assert(v.state.phase === "schedule" && v.state.currentIndex === 1, "viewer sees admin changes live");

admin.ws.send(JSON.stringify({ type: "setWinner", index: 0, teamId: "team-a" }));
await wait(300);
assert(viewer.msgs.at(-1).scores["team-a"] === 1, "score propagates");

const orig = admin.msgs.at(-1).editable;
assert(orig && !viewer.msgs.at(-1).editable, "admin gets editable config, viewer does not");
assert(JSON.stringify(viewer.msgs.at(-1).config).includes("discordId") === false, "public config hides discord ids");

viewer.ws.send(JSON.stringify({ type: "setConfig", config: orig }));
await wait(300);
assert(viewer.msgs.at(-1).type === "error", "viewer cannot edit config");

admin.ws.send(JSON.stringify({ type: "setConfig", config: { ...orig, teams: [orig.teams[0]] } }));
await wait(300);
assert(admin.msgs.at(-1).type === "error", "invalid config is rejected: " + admin.msgs.at(-1).error?.split("\n")[0]);

admin.ws.send(JSON.stringify({ type: "setConfig", config: { ...orig, name: "Renamed Live", subtitle: "edited" } }));
await wait(400);
assert(viewer.msgs.at(-1).config.name === "Renamed Live", "config edit reaches viewers live");
assert(viewer.msgs.at(-1).customized === true, "marked as customized");
assert(viewer.msgs.at(-1).state.winners[0] === "team-a", "results survive an unrelated edit");

// removing a match drops its winner
const noMatch0 = orig.schedule.slice(1);
admin.ws.send(JSON.stringify({ type: "setConfig", config: { ...orig, schedule: noMatch0 } }));
await wait(400);
assert(viewer.msgs.at(-1).state.winners[0] !== "team-a", "stale winner dropped when schedule changes");

const teamA = orig.roster.filter((r) => r.teamId === "team-a").map((r) => r.id);

const lolRuns = orig.schedule.map((e, i) => [e, i]).filter(([e]) => e.type === "match" && e.gameId === "game-1" && e.teamIds.includes("team-a")).map(([, i]) => i);
assert(lolRuns.length >= 2, "the sample has Game 1 twice for Team A");
const firstRun = teamA.slice(0, 5), secondRun = teamA.slice(3, 8);
const perMatch = orig.schedule.map((e, i) => (i === lolRuns[0] ? { ...e, lineup: { "team-a": firstRun } } : i === lolRuns[1] ? { ...e, lineup: { "team-a": secondRun } } : e));
admin.ws.send(JSON.stringify({ type: "setConfig", config: { ...orig, schedule: perMatch } }));
await wait(400);
const sch = viewer.msgs.at(-1).config.schedule;
assert(JSON.stringify(sch[lolRuns[0]].lineup["team-a"]) === JSON.stringify(firstRun) && JSON.stringify(sch[lolRuns[1]].lineup["team-a"]) === JSON.stringify(secondRun), "two runs of one game keep different lineups");
const tooMany = orig.schedule.map((e, i) => (i === lolRuns[0] ? { ...e, lineup: { "team-a": teamA.slice(0, 6) } } : e));
admin.ws.send(JSON.stringify({ type: "setConfig", config: { ...orig, schedule: tooMany } }));
await wait(300);
assert(admin.msgs.at(-1).type === "error" && admin.msgs.at(-1).error.includes("plays 5 per team"), "too many players in a lineup is rejected");
const wrongTeam = orig.schedule.map((e, i) => (i === lolRuns[0] ? { ...e, lineup: { "team-c": ["x"] } } : e));
admin.ws.send(JSON.stringify({ type: "setConfig", config: { ...orig, schedule: wrongTeam } }));
await wait(300);
assert(admin.msgs.at(-1).type === "error" && admin.msgs.at(-1).error.includes("isn't playing in this match"), "a lineup for a team not in the match is rejected: " + admin.msgs.at(-1).error?.split("\n")[0]);

admin.ws.send(JSON.stringify({ type: "resetConfig" }));
await wait(400);
assert(viewer.msgs.at(-1).config.name === orig.name && viewer.msgs.at(-1).customized === false, "reset restores the file config");

const cfgRes = await fetch(base.replace("ws", "http") + `${P}/t/${slug}/config`, { headers });
assert((await cfgRes.json()).slug === slug, "/config endpoint still works");

viewer.ws.send(JSON.stringify({ type: "resetWinners" }));
await wait(300);
assert(viewer.msgs.at(-1).type === "error", "a viewer cannot reset winners");
admin.ws.send(JSON.stringify({ type: "setWinner", index: 0, teamId: "team-a" }));
await wait(300);
assert(viewer.msgs.at(-1).scores["team-a"] >= 1, "a winner scores points");
admin.ws.send(JSON.stringify({ type: "resetWinners" }));
await wait(300);
const afterWinnersReset = viewer.msgs.at(-1);
assert(Object.keys(afterWinnersReset.state.winners).length === 0 && afterWinnersReset.scores["team-a"] === 0, "reset clears every winner and the points");

admin.ws.send(JSON.stringify({ type: "setPhase", phase: "checkin" }));
admin.ws.send(JSON.stringify({ type: "checkin", rosterId: "a1" }));
admin.ws.send(JSON.stringify({ type: "checkin", rosterId: "a4" }));
await wait(400);
viewer.ws.send(JSON.stringify({ type: "resetCheckins" }));
await wait(300);
assert(viewer.msgs.at(-1).type === "error", "a viewer cannot reset check-ins");
admin.ws.send(JSON.stringify({ type: "undoLastCheckin" }));
await wait(300);
const afterUndo = viewer.msgs.at(-1).state.checkedIn;
assert(afterUndo.a1 && !afterUndo.a4, "undo removes only the latest check-in");
admin.ws.send(JSON.stringify({ type: "resetCheckins" }));
await wait(300);
assert(Object.keys(viewer.msgs.at(-1).state.checkedIn).length === 0, "reset clears every check-in");

viewer.ws.send(JSON.stringify({ type: "setRequireDiscord", value: false }));
await wait(300);
assert(viewer.msgs.at(-1).type === "error", "viewer cannot flip the Discord switch");

admin.ws.send(JSON.stringify({ type: "setRequireDiscord", value: false }));
await wait(700);
const adminB = await open("key=dev-admin-key");
await wait(300);
assert(adminB.msgs[0].config.authProvider === "roster-pick", "Discord off: click-to-check-in mode");
const clicker = await open("player=a1");
await wait(300);
assert(clicker.msgs[0].you.rosterId === "a1", "Discord off: players are recognised by clicking");
adminB.ws.send(JSON.stringify({ type: "setPhase", phase: "checkin" }));
await wait(300);
clicker.ws.send(JSON.stringify({ type: "checkin", rosterId: "a1" }));
await wait(300);
assert(clicker.msgs.at(-1).state.checkedIn.a1, "Discord off: a click checks the player in");
adminB.ws.send(JSON.stringify({ type: "setRequireDiscord", value: null }));
await wait(700);
const after = await open("key=dev-admin-key");
await wait(300);
assert(["discord", "roster-pick"].includes(after.msgs[0].config.authProvider), "switch can return to the config default");

// unknown slug 404s
const r = await fetch(base.replace("ws", "http") + P + "/t/nope/state", { headers });
assert(r.status === 404, "unknown slug 404");
process.exit(0);
