import type { Phase } from "@showrunner/core";
import { type PublicConfig, type SessionInfo, type Snapshot, signInUrl, type useRoom } from "../api";
import { useState } from "preact/hooks";
import { ConfigEditor } from "./ConfigEditor";
import { describe } from "./Schedule";

type Room = ReturnType<typeof useRoom>;
const phases: Phase[] = ["countdown", "checkin", "schedule", "done"];

export function Admin({ room, config, snap, session, adminKey, setKey }: {
  room: Room; config: PublicConfig; snap: Snapshot; session: SessionInfo | null; adminKey: string; setKey: (k: string) => void;
}) {
  const [tab, setTab] = useState<"live" | "config">("live");
  if (snap.you.role !== "admin")
    return (
      <main class="admin">
        <h1>Admin</h1>
        {config.authProvider === "discord" && session?.enabled && !session.user && (
          <p><a class="btn primary" href={signInUrl()}>Sign in with Discord</a></p>
        )}
        {session?.user && <p class="notice">You're signed in as {session.user.name}, but that account isn't an admin. You can still use the admin key.</p>}
        <p class="notice">Enter the admin key.</p>
        <form onSubmit={(e) => { e.preventDefault(); setKey(new FormData(e.currentTarget as HTMLFormElement).get("key") as string); }}>
          <input name="key" type="password" autocomplete="off" placeholder="Admin key" />
          <button class="btn">Unlock</button>
        </form>
        {adminKey && <p class="notice warn">That key wasn't accepted.</p>}
      </main>
    );
  const { state } = snap;
  const last = config.schedule.length - 1;
  return (
    <main class="admin">
      <h1>{config.name} · admin</h1>
      <div class="row tabs" role="tablist">
        <button role="tab" aria-selected={tab === "live"} class={`btn ${tab === "live" ? "on" : ""}`} onClick={() => setTab("live")}>Live control</button>
        <button role="tab" aria-selected={tab === "config"} class={`btn ${tab === "config" ? "on" : ""}`} onClick={() => setTab("config")}>Edit tournament</button>
      </div>
      {tab === "config" ? (
        <ConfigEditor room={room} snap={snap} />
      ) : (
        <>
      {room.lastError && <p class="notice warn">{room.lastError}</p>}
      <h2>Sign-in</h2>
      <label class="switch">
        <input type="checkbox" checked={config.authProvider === "discord"}
          onChange={(e) => {
            const want = (e.target as HTMLInputElement).checked;
            if (!want && !confirm("Turn Discord off? Each player will click their own name to check in, with no sign-in. Discord sign-in and avatars go away, and you'll get back into this page with the admin key only.")) {
              (e.target as HTMLInputElement).checked = true;
              return;
            }
            room.send({ type: "setRequireDiscord", value: want });
          }} />
        <span>Require each player to sign in with Discord</span>
      </label>
      <p class="muted">
        {config.authProvider === "discord"
          ? "On: each player signs in with Discord and can check in only as themselves."
          : "Off: Discord is disabled everywhere. A player who has the site password clicks a name to check in, and nothing stops them clicking someone else's."}
        {snap.discordConfigured === false && config.authProvider !== "discord" && " Discord sign-in isn't set up on the server, so you can't turn this on yet."}
      </p>
      <h2>Phase</h2>
      <div class="row">
        {phases.map((p) => (
          <button key={p} class={`btn ${state.phase === p ? "on" : ""}`} onClick={() => room.send({ type: "setPhase", phase: p })}>{p}</button>
        ))}
      </div>
      {(() => {
        const here = config.roster.filter((r) => state.checkedIn[r.id]).length;
        return (
          <>
            <h2>Check-ins ({here}/{config.roster.length})</h2>
            <div class="row wrap">
              <button class="btn" disabled={here === 0} onClick={() => room.send({ type: "undoLastCheckin" })}>Undo last check-in</button>
              <button class="btn" disabled={here === 0}
                onClick={() => { if (confirm(`Reset all check-ins? You'll clear ${here} ${here === 1 ? "player" : "players"}, and each of them will need to check in again.`)) room.send({ type: "resetCheckins" }); }}>
                Reset all check-ins
              </button>
            </div>
            <p class="muted">Click a name to check that player in, or to undo that one check-in.</p>
            <div class="row wrap">
              {config.roster.map((p) => (
                <button key={p.id} class={`btn small ${state.checkedIn[p.id] ? "on" : ""}`}
                  onClick={() => room.send({ type: state.checkedIn[p.id] ? "uncheckin" : "checkin", rosterId: p.id })}>{p.name}</button>
              ))}
              {config.roster.length === 0 && <p class="muted">Your roster is empty. Add players on the Edit tournament tab.</p>}
            </div>
          </>
        );
      })()}
      <h2>Schedule ({state.currentIndex + 1}/{last + 1})</h2>
      <div class="row">
        <button class="btn" onClick={() => room.send({ type: "back" })}>◀ Back</button>
        <button class="btn primary" onClick={() => room.send({ type: "advance" })}>Next ▶</button>
        {(() => {
          const decided = Object.keys(state.winners).length;
          return (
            <button class="btn" disabled={decided === 0}
              onClick={() => { if (confirm(`Reset all winners? You'll clear ${decided} ${decided === 1 ? "result" : "results"}, and the points from ${decided === 1 ? "it" : "them"} go too. The match you're on stays where it is.`)) room.send({ type: "resetWinners" }); }}>
              Reset all winners
            </button>
          );
        })()}
      </div>
      <ol class="admin-list">
        {config.schedule.map((_, i) => {
          const d = describe(config, i);
          return (
            <li key={i} class={i === state.currentIndex ? "current" : ""}>
              <button class="link" onClick={() => room.send({ type: "goto", index: i })}>{d.title} {d.sub && `· ${d.sub}`}</button>
              {d.match && (
                <span class="row">
                  {d.teams.map((id) => (
                    <button key={id} class={`btn small ${state.winners[i] === id ? "on" : ""}`}
                      onClick={() => room.send({ type: "setWinner", index: i, teamId: state.winners[i] === id ? null : id })}>
                      {config.teams.find((t) => t.id === id)?.name} won
                    </button>
                  ))}
                  {state.winners[i] && (
                    <button class="btn small" onClick={() => room.send({ type: "setWinner", index: i, teamId: null })}>Clear</button>
                  )}
                </span>
              )}
            </li>
          );
        })}
      </ol>
      {config.scoring.type === "manual" && (
        <>
          <h2>Scores</h2>
          {config.teams.map((t) => (
            <label key={t.id} class="row">{t.name}
              <input type="number" value={snap.scores[t.id] ?? 0}
                onChange={(e) => room.send({ type: "setManualScore", teamId: t.id, score: Number((e.target as HTMLInputElement).value) })} />
            </label>
          ))}
        </>
      )}
        </>
      )}
    </main>
  );
}
