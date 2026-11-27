import { useEffect, useRef, useState } from "preact/hooks";
import type { EditableConfig } from "@showrunner/core";
import { allMatches, orderNoBackToBack, withBreakAfter } from "@showrunner/core/schedule";
import { autoAssignLineups, unassignedPlayers } from "@showrunner/core/lineups";
import { parseRosterText, uniqueId } from "@showrunner/core/roster";
import type { Snapshot, useRoom } from "../api";

type Room = ReturnType<typeof useRoom>;
type Draft = EditableConfig;
type Entry = Draft["schedule"][number];

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
const blank = (v?: string) => (v && v.trim() ? v.trim() : undefined);

const pad = (n: number) => String(n).padStart(2, "0");
function toLocalInput(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// "nobody assigned" and "no entry" look the same
function cleanSchedule(s: Draft["schedule"]): Draft["schedule"] {
  return s.map((e) => {
    if (e.type !== "match") return e;
    const { lineup, ...rest } = e;
    const kept = Object.fromEntries(Object.entries(lineup ?? {}).filter(([, ids]) => ids.length));
    return Object.keys(kept).length ? { ...rest, lineup: kept } : rest;
  });
}

// strip empty optionals so validation sees what we mean
function clean(d: Draft): Draft {
  return {
    ...d,
    subtitle: blank(d.subtitle),
    games: d.games.map((g) => ({ id: g.id.trim(), name: g.name.trim(), icon: blank(g.icon), color: blank(g.color), points: g.points, teamSize: g.teamSize })),
    teams: d.teams.map((t) => ({ id: t.id.trim(), name: t.name.trim(), color: blank(t.color), logoUrl: blank(t.logoUrl) })),
    roster: d.roster.map((r) => ({
      id: r.id.trim(), name: r.name.trim(), teamId: r.teamId,
      discordId: blank(r.discordId),
    })),
    theme: { ...d.theme, accent: blank(d.theme.accent) },
    schedule: cleanSchedule(d.schedule),
  };
}

function Field({ label, children, wide }: { label: string; children: preact.ComponentChildren; wide?: boolean }) {
  return (
    <label class={`field ${wide ? "wide" : ""}`}>
      <span class="field-label">{label}</span>
      {children}
    </label>
  );
}

export function ConfigEditor({ room, snap }: { room: Room; snap: Snapshot }) {
  const remote = snap.editable!;
  const discordOn = snap.config.authProvider === "discord";
  const [draft, setDraft] = useState<Draft>(() => clone(remote));
  const pendingSave = useRef(false);
  const [bulk, setBulk] = useState("");
  const [bulkErrors, setBulkErrors] = useState<string[]>([]);
  const [breakAfter, setBreakAfter] = useState("5");
  const [genError, setGenError] = useState("");

  // after a save or reset, show the server's normalized copy
  const remoteJson = JSON.stringify(remote);
  useEffect(() => {
    if (pendingSave.current) { setDraft(clone(remote)); pendingSave.current = false; }
  }, [remoteJson]);

  const dirty = JSON.stringify(clean(draft)) !== JSON.stringify(clean(remote));
  const edit = (fn: (d: Draft) => void) => setDraft((prev) => { const next = clone(prev); fn(next); return next; });
  const save = () => { pendingSave.current = true; room.send({ type: "setConfig", config: clean(draft) }); };
  const reset = () => {
    if (!confirm("Discard all your edits and go back to the config file's version?")) return;
    pendingSave.current = true;
    room.send({ type: "resetConfig" });
  };

  const teamName = (id: string) => draft.teams.find((t) => t.id === id)?.name || id;
  const gameName = (id: string) => draft.games.find((g) => g.id === id)?.name || id;

  // renaming an id updates everything that points at it
  const renameTeamId = (i: number, to: string) => edit((d) => {
    const from = d.teams[i]!.id;
    d.teams[i]!.id = to;
    d.roster.forEach((r) => { if (r.teamId === from) r.teamId = to; });
    d.schedule.forEach((s) => {
      if (s.type !== "match") return;
      s.teamIds = s.teamIds.map((t) => (t === from ? to : t)) as [string, string];
      if (s.lineup?.[from]) { s.lineup[to] = s.lineup[from]!; delete s.lineup[from]; }
    });
  });
  const renameGameId = (i: number, to: string) => edit((d) => {
    const from = d.games[i]!.id;
    d.games[i]!.id = to;
    d.schedule.forEach((s) => { if (s.type === "match" && s.gameId === from) s.gameId = to; });
  });

  const addTeam = () => edit((d) => {
    const id = uniqueId("team", new Set(d.teams.map((t) => t.id)));
    d.teams.push({ id, name: `Team ${d.teams.length + 1}` });
  });
  const addGame = () => edit((d) => {
    const id = uniqueId("game", new Set(d.games.map((g) => g.id)));
    d.games.push({ id, name: `Game ${d.games.length + 1}` });
  });
  const addPlayer = () => edit((d) => {
    const id = uniqueId("player", new Set(d.roster.map((r) => r.id)));
    d.roster.push({ id, name: "", teamId: d.teams[0]?.id ?? "" });
  });
  const removeFromLineups = (d: Draft, playerId: string) => {
    for (const e of d.schedule)
      if (e.type === "match" && e.lineup) for (const [t, ids] of Object.entries(e.lineup)) e.lineup[t] = ids.filter((x) => x !== playerId);
  };
  const toggleLineup = (matchIndex: number, teamId: string, playerId: string) => edit((d) => {
    const e = d.schedule[matchIndex];
    if (e?.type !== "match") return;
    const ids = ((e.lineup ??= {})[teamId] ??= []);
    const at = ids.indexOf(playerId);
    if (at >= 0) ids.splice(at, 1); else ids.push(playerId);
  });
  const hasLineups = draft.schedule.some((e) => e.type === "match" && Object.values(e.lineup ?? {}).some((ids) => ids.length));
  const autoFill = () => {
    if (hasLineups && !confirm("Replace all your current lineups with an automatic, even spread?")) return;
    edit((d) => { d.schedule = autoAssignLineups(d); });
  };
  const matchNumber = (i: number) => draft.schedule.slice(0, i + 1).filter((e) => e.type === "match").length;
  // latest earlier match of the same game with a lineup, or -1
  const earlierRun = (i: number) => {
    const here = draft.schedule[i];
    if (here?.type !== "match") return -1;
    for (let j = i - 1; j >= 0; j--) {
      const e = draft.schedule[j];
      if (e?.type === "match" && e.gameId === here.gameId && Object.values(e.lineup ?? {}).some((ids) => ids.length)) return j;
    }
    return -1;
  };
  const copyFromEarlier = (i: number) => edit((d) => {
    const here = d.schedule[i], from = d.schedule[earlierRun(i)];
    if (here?.type !== "match" || from?.type !== "match") return;
    for (const t of here.teamIds) if (from.lineup?.[t]) (here.lineup ??= {})[t] = [...from.lineup[t]!];
  });
  const idle = unassignedPlayers(draft);
  const matchesPlayed = (p: { id: string; teamId: string }) =>
    draft.schedule.filter((e) => e.type === "match" && (e.lineup?.[p.teamId] ?? []).includes(p.id)).length;
  const moveGame = (i: number, by: number) => edit((d) => {
    const j = i + by;
    if (j < 0 || j >= d.games.length) return;
    [d.games[i], d.games[j]] = [d.games[j]!, d.games[i]!];
  });
  const num = (v: string): number | undefined => (v.trim() === "" || isNaN(Number(v)) ? undefined : Number(v));
  const defaultPts = draft.scoring.type === "perMatchWin" ? draft.scoring.pointsPerWin : 1;
  const move = (i: number, by: number) => edit((d) => {
    const j = i + by;
    if (j < 0 || j >= d.schedule.length) return;
    [d.schedule[i], d.schedule[j]] = [d.schedule[j]!, d.schedule[i]!];
  });

  const importBulk = () => {
    const { rows, errors } = parseRosterText(bulk, draft.teams, draft.roster.map((r) => r.id), { discord: discordOn });
    setBulkErrors(errors);
    if (rows.length) edit((d) => { d.roster.push(...rows); });
    if (!errors.length) setBulk("");
  };

  const generate = () => {
    setGenError("");
    if (draft.schedule.length && !confirm("Replace your whole schedule, including every lineup in it, with a generated round robin?")) return;
    const ordered = orderNoBackToBack(allMatches(draft.teams.map((t) => t.id), draft.games.map((g) => g.id)));
    if (!ordered) return setGenError("Your games can't be ordered without repeating one back to back. Add a game, or edit the schedule by hand.");
    const n = parseInt(breakAfter, 10);
    edit((d) => { d.schedule = n > 0 && n < ordered.length ? withBreakAfter(ordered, n) : ordered; });
  };

  const setEntry = (i: number, e: Entry) => edit((d) => { d.schedule[i] = e; });
  const firstTeam = draft.teams[0]?.id ?? "";
  const secondTeam = draft.teams[1]?.id ?? firstTeam;

  return (
    <div class="editor">
      <div class="notice">
        {snap.customized
          ? "You're running an edited copy of the tournament, saved on the server. It overrides the config file."
          : "You're looking at the config file's version. When you save, you create an edited copy on the server that overrides the file."}
        {snap.customized && <> <button class="link" onClick={reset}>Reset to file version</button></>}
      </div>
      <p class="muted">If you change the roster or schedule during play, results can shift: any winner or check-in that no longer matches is dropped automatically.</p>
      {room.lastError && <pre class="notice warn errors">{room.lastError}</pre>}

      <h2>Event</h2>
      <div class="fields">
        <Field label="Name" wide><input value={draft.name} onInput={(e) => edit((d) => { d.name = (e.target as HTMLInputElement).value; })} /></Field>
        <Field label="Subtitle" wide><input value={draft.subtitle ?? ""} onInput={(e) => edit((d) => { d.subtitle = (e.target as HTMLInputElement).value; })} /></Field>
        <Field label="Starts at (your local time)">
          <input type="datetime-local" value={toLocalInput(draft.startsAt)}
            onInput={(e) => { const v = (e.target as HTMLInputElement).value; if (v) edit((d) => { d.startsAt = new Date(v).toISOString(); }); }} />
        </Field>
        <Field label="Accent color">
          <span class="row">
            <input type="color" value={/^#[0-9a-f]{6}$/i.test(draft.theme.accent ?? "") ? draft.theme.accent : "#3d6fc4"}
              onInput={(e) => edit((d) => { d.theme.accent = (e.target as HTMLInputElement).value; })} />
            <input class="narrow" value={draft.theme.accent ?? ""} placeholder="#3d6fc4" onInput={(e) => edit((d) => { d.theme.accent = (e.target as HTMLInputElement).value; })} />
          </span>
        </Field>
      </div>

      <h2>Games</h2>
      <p class="muted">The order here is the order your games rotate when you generate a round robin. Points is what a win is worth (leave it blank to use your scoring default). Size is how many players a team fields in that game (leave it blank for no limit).</p>
      {draft.games.map((g, i) => (
        <div class="erow game" key={i}>
          <input aria-label="Game icon" class="icon" placeholder="🎮" value={g.icon ?? ""} onInput={(e) => edit((d) => { d.games[i]!.icon = (e.target as HTMLInputElement).value; })} />
          <input aria-label="Game name" value={g.name} onInput={(e) => edit((d) => { d.games[i]!.name = (e.target as HTMLInputElement).value; })} />
          <input aria-label="Points per win" class="num" type="number" min="0" step="any" placeholder={`${defaultPts} pts`} value={g.points ?? ""}
            onInput={(e) => edit((d) => { d.games[i]!.points = num((e.target as HTMLInputElement).value); })} />
          <input aria-label="Players per team" class="num" type="number" min="1" step="1" placeholder="size" title="Players per team in this game" value={g.teamSize ?? ""}
            onInput={(e) => edit((d) => { d.games[i]!.teamSize = num((e.target as HTMLInputElement).value); })} />
          <input aria-label="Game id" class="id" value={g.id} onChange={(e) => renameGameId(i, (e.target as HTMLInputElement).value)} />
          <span class="row">
            <button class="btn small" disabled={i === 0} onClick={() => moveGame(i, -1)} aria-label={`Move ${g.name} up`}>↑</button>
            <button class="btn small" disabled={i === draft.games.length - 1} onClick={() => moveGame(i, 1)} aria-label={`Move ${g.name} down`}>↓</button>
            <button class="btn small" disabled={draft.games.length <= 1} onClick={() => edit((d) => { d.games.splice(i, 1); })} aria-label={`Remove ${g.name}`}>✕</button>
          </span>
        </div>
      ))}
      <button class="btn small" onClick={addGame}>+ Add game</button>

      <h2>Teams</h2>
      {draft.teams.map((t, i) => (
        <div class="erow" key={i}>
          <input type="color" aria-label="Team color" value={/^#[0-9a-f]{6}$/i.test(t.color ?? "") ? t.color : "#3d6fc4"}
            onInput={(e) => edit((d) => { d.teams[i]!.color = (e.target as HTMLInputElement).value; })} />
          <input aria-label="Team name" value={t.name} onInput={(e) => edit((d) => { d.teams[i]!.name = (e.target as HTMLInputElement).value; })} />
          <input aria-label="Team logo link" placeholder="Logo image link (optional)" value={t.logoUrl ?? ""} onInput={(e) => edit((d) => { d.teams[i]!.logoUrl = (e.target as HTMLInputElement).value; })} />
          <input aria-label="Team id" class="id" value={t.id} onChange={(e) => renameTeamId(i, (e.target as HTMLInputElement).value)} />
          <button class="btn small" disabled={draft.teams.length <= 2} onClick={() => edit((d) => { d.teams.splice(i, 1); })} aria-label={`Remove ${t.name}`}>✕</button>
        </div>
      ))}
      <button class="btn small" onClick={addTeam}>+ Add team</button>

      <h2>Players ({draft.roster.length})</h2>
      {discordOn && <p class="muted">To find a Discord ID, turn on Developer Mode in Discord (Settings &gt; Advanced), then right-click the person and choose Copy User ID.</p>}
      {!discordOn && <p class="notice">You've switched Discord off (Live control tab), so Discord IDs and avatars are hidden and each player shows their initials.</p>}
      {discordOn && <div class="notice avatars">
        {snap.avatars?.botConfigured
          ? <>You get a player's Discord avatar as soon as you give them a Discord ID.</>
          : <>You haven't set a Discord bot token, so a player's avatar only appears after they sign in. To fetch avatars for your whole roster, create a bot in your Discord app and set the <code>DISCORD_BOT_TOKEN</code> secret (see the docs).</>}
        {snap.avatars?.botConfigured && <> <button class="btn small" onClick={() => room.send({ type: "refreshAvatars" })}>Refresh avatars from Discord</button></>}
      </div>}
      {draft.roster.map((r, i) => (
        <div class="erow player" key={i}>
          {(discordOn && r.discordId && snap.avatars?.urls[r.discordId])
            ? <img class="avatar mini" alt="" src={snap.avatars.urls[r.discordId]} width={24} height={24} />
            : <span class="avatar mini initials" aria-hidden="true">{(r.name || "?").slice(0, 2).toUpperCase()}</span>}
          <input aria-label="Player name" placeholder="Name" value={r.name} onInput={(e) => edit((d) => { d.roster[i]!.name = (e.target as HTMLInputElement).value; })} />
          <select aria-label="Team" value={r.teamId} onChange={(e) => edit((d) => { removeFromLineups(d, d.roster[i]!.id); d.roster[i]!.teamId = (e.target as HTMLSelectElement).value; })}>
            {draft.teams.map((t) => <option value={t.id} key={t.id}>{t.name}</option>)}
          </select>
          {discordOn && <input aria-label="Discord ID" class="mono" placeholder="Discord ID" value={r.discordId ?? ""} onInput={(e) => edit((d) => { d.roster[i]!.discordId = (e.target as HTMLInputElement).value; })} />}
          <span class={`plays ${matchesPlayed(r) ? "" : "none"}`}>
            {(() => { const n = matchesPlayed(r); return n ? `${n} match${n === 1 ? "" : "es"}` : "no matches"; })()}
          </span>
          <button class="btn small" onClick={() => edit((d) => { const [gone] = d.roster.splice(i, 1); if (gone) removeFromLineups(d, gone.id); })} aria-label={`Remove ${r.name || "player"}`}>✕</button>
        </div>
      ))}
      <button class="btn small" onClick={addPlayer}>+ Add player</button>
      <details class="bulk">
        <summary>Paste a list of players</summary>
        <p class="muted">Put one player on each line: <code>name, team{discordOn ? ", discord id" : ""}</code>. For the team, use its name or its id.{discordOn ? " The Discord ID is optional." : ""}</p>
        <textarea rows={6} value={bulk} placeholder={"Player 1, Team A, 123456789012345678\nPlayer 2, Team B"} onInput={(e) => setBulk((e.target as HTMLTextAreaElement).value)} />
        <div><button class="btn small" disabled={!bulk.trim()} onClick={importBulk}>Add these players</button></div>
        {bulkErrors.length > 0 && <pre class="notice warn errors">{bulkErrors.join("\n")}</pre>}
      </details>

      <h2>Schedule ({draft.schedule.length})</h2>
      <div class="erow gen">
        <button class="btn small" onClick={generate}>Generate round robin</button>
        <label>with a break after match <input class="num" type="number" min="0" value={breakAfter} onInput={(e) => setBreakAfter((e.target as HTMLInputElement).value)} /></label>
      </div>
      {genError && <p class="notice warn">{genError}</p>}
      {draft.schedule.map((s, i) => (
        <div class="erow sched" key={i}>
          <span class="idx">{i + 1}</span>
          {s.type === "match" ? (
            <>
              <select aria-label="Game" value={s.gameId} onChange={(e) => setEntry(i, { ...s, gameId: (e.target as HTMLSelectElement).value })}>
                {draft.games.map((g) => <option value={g.id} key={g.id}>{g.name}</option>)}
                {!draft.games.some((g) => g.id === s.gameId) && <option value={s.gameId}>{gameName(s.gameId)} (missing)</option>}
              </select>
              <input aria-label="Points for this match" class="num" type="number" min="0" step="any"
                placeholder={`${draft.games.find((g) => g.id === s.gameId)?.points ?? defaultPts} pts`} value={s.points ?? ""}
                onInput={(e) => setEntry(i, { ...s, points: num((e.target as HTMLInputElement).value) })} />
              {[0, 1].map((k) => (
                <select aria-label={k ? "Team B" : "Team A"} key={k} value={s.teamIds[k]}
                  onChange={(e) => {
                    const t = [...s.teamIds] as [string, string];
                    t[k] = (e.target as HTMLSelectElement).value;
                    const lineup = s.lineup ? Object.fromEntries(Object.entries(s.lineup).filter(([id]) => t.includes(id))) : undefined;
                    setEntry(i, { ...s, teamIds: t, lineup });
                  }}>
                  {draft.teams.map((t) => <option value={t.id} key={t.id}>{t.name}</option>)}
                  {!draft.teams.some((t) => t.id === s.teamIds[k]) && <option value={s.teamIds[k]}>{teamName(s.teamIds[k]!)} (missing)</option>}
                </select>
              ))}
            </>
          ) : (
            <input aria-label="Label" value={s.label ?? ""} placeholder={s.type === "break" ? "Break" : "Label"}
              onInput={(e) => setEntry(i, { ...s, label: (e.target as HTMLInputElement).value } as Entry)} />
          )}
          <span class="row">
            <button class="btn small" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move up">↑</button>
            <button class="btn small" disabled={i === draft.schedule.length - 1} onClick={() => move(i, 1)} aria-label="Move down">↓</button>
            <button class="btn small" onClick={() => edit((d) => { d.schedule.splice(i, 1); })} aria-label="Remove entry">✕</button>
          </span>
        </div>
      ))}
      <div class="row wrap">
        <button class="btn small" onClick={() => edit((d) => { d.schedule.push({ type: "match", gameId: d.games[0]!.id, teamIds: [firstTeam, secondTeam] }); })}>+ Match</button>
        <button class="btn small" onClick={() => edit((d) => { d.schedule.push({ type: "break", label: "Break" }); })}>+ Break</button>
        <button class="btn small" onClick={() => edit((d) => { d.schedule.push({ type: "custom", label: "Awards" }); })}>+ Custom</button>
      </div>

      <h2>Lineups</h2>
      <p class="muted">Every scheduled match has its own lineup, so a game you play twice can use different players each time. The live page shows the lineup for the match that's on.</p>
      <div class="erow">
        <button class="btn small" onClick={autoFill}>Auto-fill lineups evenly</button>
        {idle.length > 0 && draft.roster.length > 0 && (
          <span class="warn-text">Not in any match: {idle.map((p) => p.name || p.id).join(", ")}</span>
        )}
      </div>
      {draft.schedule.every((e) => e.type !== "match") && <p class="muted">Add matches to your schedule first, then choose who plays each one.</p>}
      {draft.schedule.map((e, i) => {
        if (e.type !== "match") return null;
        const g = draft.games.find((x) => x.id === e.gameId);
        const from = earlierRun(i);
        return (
          <div class="lineup-game" key={i}>
            <h3>
              Match {matchNumber(i)}: {g?.icon ? `${g.icon} ` : ""}{g?.name ?? e.gameId}{" "}
              <span class="muted">{g?.teamSize ? `${g.teamSize} per team` : "no size limit"}</span>
            </h3>
            {e.teamIds.map((teamId) => {
              const mine = draft.roster.filter((r) => r.teamId === teamId);
              const chosen = e.lineup?.[teamId] ?? [];
              const over = !!g?.teamSize && chosen.length > g.teamSize;
              return (
                <div class="lineup-team" key={teamId}>
                  <span class="lineup-name">{teamName(teamId)}</span>
                  <span class={over ? "warn-text" : "muted"}>{chosen.length}{g?.teamSize ? ` / ${g.teamSize}` : ""}</span>
                  <div class="chips">
                    {mine.map((p) => (
                      <button key={p.id} class={`chip ${chosen.includes(p.id) ? "on" : ""}`} aria-pressed={chosen.includes(p.id)}
                        onClick={() => toggleLineup(i, teamId, p.id)}>{p.name || p.id}</button>
                    ))}
                    {mine.length === 0 && <span class="muted">No players on this team yet.</span>}
                  </div>
                </div>
              );
            })}
            {from >= 0 && (
              <button class="btn small" onClick={() => copyFromEarlier(i)}>Copy lineup from match {matchNumber(from)}</button>
            )}
          </div>
        );
      })}

      <h2>Scoring</h2>
      <div class="erow">
        <select aria-label="Scoring" value={draft.scoring.type}
          onChange={(e) => edit((d) => { d.scoring = (e.target as HTMLSelectElement).value === "manual" ? { type: "manual" } : { type: "perMatchWin", pointsPerWin: 1 }; })}>
          <option value="perMatchWin">Points for each match win</option>
          <option value="manual">I enter team scores by hand</option>
        </select>
        {draft.scoring.type === "perMatchWin" && (
          <label>points per win <input class="num" type="number" min="0" step="any" value={draft.scoring.pointsPerWin}
            onInput={(e) => edit((d) => { d.scoring = { type: "perMatchWin", pointsPerWin: Number((e.target as HTMLInputElement).value) }; })} /></label>
        )}
      </div>

      <div class="savebar">
        <button class="btn primary" disabled={!dirty} onClick={save}>{dirty ? "Save changes" : "Saved"}</button>
        <button class="btn" disabled={!dirty} onClick={() => setDraft(clone(remote))}>Discard edits</button>
        {dirty && <span class="muted">You have unsaved changes</span>}
      </div>
    </div>
  );
}
