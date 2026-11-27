import { matchLineupPlayers } from "@showrunner/core/lineups";
import { winPoints } from "@showrunner/core/scoring";
import type { PublicConfig, Snapshot } from "../api";
import { teamColor, teamInitial, teamInk } from "../theme";
import { Avatar } from "./Avatar";

export function describe(config: PublicConfig, i: number) {
  const e = config.schedule[i]!;
  if (e.type === "match") {
    const game = config.games.find((x) => x.id === e.gameId);
    const g = `${game?.icon ? `${game.icon} ` : ""}${game?.name ?? e.gameId}`;
    const t = e.teamIds.map((id) => config.teams.find((x) => x.id === id)?.name ?? id);
    const pts = winPoints(config, i);
    return { title: g, sub: `${t[0]} vs ${t[1]}`, pts, gameId: e.gameId, match: true as const, teams: e.teamIds };
  }
  return { title: e.type === "break" ? (e.label ?? "Break") : e.label, sub: "", pts: 0, gameId: "", match: false as const, teams: [] as string[] };
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function TeamBadge({ config, teamId }: { config: PublicConfig; teamId: string }) {
  const team = config.teams.find((t) => t.id === teamId);
  if (team?.logoUrl) return <img class="badge-logo" src={team.logoUrl} alt="" width={28} height={28} />;
  const color = teamColor(config, teamId);
  return <span class="badge-initial" style={{ background: color, color: teamInk(color) }} aria-hidden="true">{teamInitial(team?.name ?? teamId)}</span>;
}

// a break or any non-match entry starts a new round
function rounds(config: PublicConfig) {
  const out: { matches: number[]; after?: string }[] = [];
  let cur: { matches: number[]; after?: string } = { matches: [] };
  let trailing: string | undefined;
  config.schedule.forEach((e, i) => {
    if (e.type === "match") { cur.matches.push(i); trailing = undefined; return; }
    const label = describe(config, i).title;
    if (cur.matches.length) { out.push(cur); cur = { matches: [], after: label }; }
    else cur.after = cur.after ? `${cur.after}, ${label}` : label;
    trailing = label;
  });
  if (cur.matches.length) out.push(cur);
  return { rounds: out, trailing: cur.matches.length ? undefined : trailing };
}

function Side({ config, snap, teamId, index }: { config: PublicConfig; snap: Snapshot; teamId: string; index: number }) {
  const team = config.teams.find((t) => t.id === teamId);
  const players = matchLineupPlayers(config, index, teamId);
  return (
    <div class="side" style={{ "--team": teamColor(config, teamId) }}>
      <div class="side-head">
        <TeamBadge config={config} teamId={teamId} />
        <div>
          <h3 class="side-name">{team?.name ?? teamId}</h3>
          <p class="muted">{plural(snap.scores[teamId] ?? 0, "point")}</p>
        </div>
      </div>
      {players.length > 0 ? (
        <ul class="lineup">
          {players.map((p) => (
            <li key={p.id}>
              <span class="tile-art"><Avatar name={p.name} url={p.avatarUrl} /></span>
              <span class="tile-name">{p.name}</span>
            </li>
          ))}
        </ul>
      ) : <p class="muted">Lineup not set.</p>}
    </div>
  );
}

function MatchCard({ config, snap, i, status, isNext }: { config: PublicConfig; snap: Snapshot; i: number; status: string; isNext: boolean }) {
  const e = config.schedule[i];
  if (!e || e.type !== "match") return null;
  const d = describe(config, i);
  const winner = snap.state.winners[i];
  const matchNo = config.schedule.slice(0, i + 1).filter((s) => s.type === "match").length;
  return (
    <li class={`mcard ${status}`}>
      <div class="mhead">
        <span>{matchNo}</span>
        <span class="mgame">{d.title}</span>
        <span>{plural(d.pts, "pt")}</span>
        {status === "current" ? <span class="tag live">Live</span> : isNext && !winner ? <span class="tag next">Up next</span> : null}
      </div>
      {e.teamIds.map((id) => (
        <div class={`mrow ${winner === id ? "won" : winner ? "lost" : ""}`} key={id}>
          <TeamBadge config={config} teamId={id} />
          <span class="mname">{config.teams.find((t) => t.id === id)?.name ?? id}</span>
          <span class="mres">{winner === id ? `+${d.pts}` : winner ? "" : "–"}</span>
        </div>
      ))}
    </li>
  );
}

export function Schedule({ config, snap }: { config: PublicConfig; snap: Snapshot }) {
  const { state, scores } = snap;
  const done = state.phase === "done";
  const cur = config.schedule[state.currentIndex];
  const ranked = [...config.teams].sort((a, b) => (scores[b.id] ?? 0) - (scores[a.id] ?? 0));
  const matchNo = (i: number) => config.schedule.slice(0, i + 1).filter((s) => s.type === "match").length;
  const totalMatches = config.schedule.filter((s) => s.type === "match").length;
  const nextIndex = done ? -1 : config.schedule.findIndex((s, i) => i > state.currentIndex && s.type === "match");
  const top = ranked[0];
  const tied = ranked.length > 1 && (scores[ranked[1]!.id] ?? 0) === (scores[top!.id] ?? 0);
  const { rounds: groups, trailing } = rounds(config);
  const statusOf = (i: number) => (done || i < state.currentIndex ? "past" : i === state.currentIndex ? "current" : "next");

  return (
    <section>
      {done ? (
        <div class="champions">
          <p class="label">Final</p>
          <p class="big">{tied ? "Tied at the top" : `${top?.name} wins`}</p>
          <p class="muted">{plural(scores[top!.id] ?? 0, "point")}</p>
        </div>
      ) : cur?.type === "match" ? (
        <div class="live-card" key={state.currentIndex}>
          <div class="live-head">
            <span class="tag live">Live</span>
            <span class="label">Match {matchNo(state.currentIndex)} of {totalMatches} · Worth {plural(winPoints(config, state.currentIndex), "point")}</span>
          </div>
          <h2 class="live-game">{describe(config, state.currentIndex).title}</h2>
          <div class="versus">
            <Side config={config} snap={snap} teamId={cur.teamIds[0]} index={state.currentIndex} />
            <span class="vs" aria-hidden="true">VS</span>
            <Side config={config} snap={snap} teamId={cur.teamIds[1]} index={state.currentIndex} />
          </div>
        </div>
      ) : cur ? (
        <div class="interlude" key={state.currentIndex}>
          <p class="label">Now</p>
          <p class="big">{describe(config, state.currentIndex).title}</p>
          {nextIndex >= 0 && <p class="muted">Up next: {describe(config, nextIndex).title}, {describe(config, nextIndex).sub}</p>}
        </div>
      ) : null}

      <h2 class="label section-title">Standings</h2>
      <ol class="standings">
        {ranked.map((t, i) => (
          <li key={t.id} style={{ "--team": teamColor(config, t.id) }}>
            <span class="rank">{i + 1}</span>
            <TeamBadge config={config} teamId={t.id} />
            <span class="sname">{t.name}</span>
            <strong class="spts">{scores[t.id] ?? 0}</strong>
          </li>
        ))}
      </ol>

      <h2 class="label section-title">Matches</h2>
      <div class="rounds">
        {groups.map((g, n) => (
          <section class="round" key={n}>
            <h3 class="round-head">Round {n + 1}</h3>
            {g.after && <p class="round-note label">After {g.after}</p>}
            <ul>
              {g.matches.map((i) => <MatchCard key={i} config={config} snap={snap} i={i} status={statusOf(i)} isNext={i === nextIndex} />)}
            </ul>
          </section>
        ))}
      </div>
      {trailing && <p class="rounds-foot"><span class="tag">{trailing}</span></p>}
    </section>
  );
}
