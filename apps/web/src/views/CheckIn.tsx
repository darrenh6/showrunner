import { useState } from "preact/hooks";
import type { PublicConfig, SessionInfo, Snapshot, useRoom } from "../api";
import { teamColor } from "../theme";
import { Avatar } from "./Avatar";
import { DiscordStatus } from "./SignIn";

type Room = ReturnType<typeof useRoom>;

export function CheckIn({ room, config, snap, session, pick, meId }: {
  room: Room; config: PublicConfig; snap: Snapshot; session: SessionInfo | null; pick: (id: string) => void; meId: string;
}) {
  const { checkedIn } = snap.state;
  const total = config.roster.length;
  const done = config.roster.filter((r) => checkedIn[r.id]).length;
  const isDiscord = config.authProvider === "discord";
  const isAdmin = snap.you.role === "admin";

  // pick a name, then lock in
  const [sel, setSel] = useState("");
  const known = isDiscord ? (snap.you.rosterId ?? "") : meId;
  const selectedId = config.roster.some((r) => r.id === (sel || known)) ? (sel || known) : "";
  const selected = config.roster.find((r) => r.id === selectedId);
  const selectedIn = !!selected && !!checkedIn[selected.id];

  const toggle = (id: string) => room.send({ type: checkedIn[id] ? "uncheckin" : "checkin", rosterId: id });

  const onTile = (id: string) => {
    if (isAdmin) return toggle(id);
    if (isDiscord && snap.you.rosterId !== id) return;  // discord: only your own tile
    setSel(id);
  };

  const lockIn = () => {
    if (!selected) return;
    const id = selected.id;
    if (isDiscord) {
      if (snap.you.rosterId === id) toggle(id);
      return;
    }
    if (!checkedIn[id]) pick(id);
    // picking a name changes identity and reconnects the socket, so send once it's live
    if (snap.you.rosterId === id) toggle(id);
    else if (!checkedIn[id]) setTimeout(() => room.send({ type: "checkin", rosterId: id }), 600);
  };

  const hint = isAdmin
    ? "You're an admin: click any tile to check that player in or out."
    : !selected
      ? isDiscord && !snap.you.rosterId ? "Sign in with Discord to verify your identity." : "Click on your avatar and then check in."
      : selectedIn
        ? `You're checked in as ${selected.name}.`
        : `Hello, ${selected.name}! Click the button below to check in.`;

  return (
    <section>
      <div class="pick-head">
        <h2>Check in</h2>
        <div class="pick-count" role="status" aria-label={`${done} of ${total} checked in`}>
          <span class="rule" /><strong>{done}</strong><span class="rule" />
        </div>
        <p class="pick-sub muted">of {total} here</p>
      </div>
      <div class="arc" aria-hidden="true" />
      <p class="arc-label">Lobby</p>
      <p class="legend label">
        <span><i class="swatch in" />Checked in</span>
        <span><i class="swatch" />Not yet</span>
        <span><i class="swatch sel" />You</span>
      </p>

      {isDiscord && (
        <DiscordStatus session={session} snap={snap} rosterName={config.roster.find((r) => r.id === snap.you.rosterId)?.name} />
      )}
      {room.lastError && <p class="notice warn">{room.lastError}</p>}

      <div class="teams">
        {config.teams.map((team) => {
          const members = config.roster.filter((r) => r.teamId === team.id);
          const here = members.filter((m) => checkedIn[m.id]).length;
          return (
            <section class="team-block" key={team.id} style={{ "--team": teamColor(config, team.id) }}>
              <div class="team-head">
                {team.logoUrl && <img class="badge-logo" src={team.logoUrl} alt="" width={28} height={28} />}
                <h3 class="team-name">{team.name}</h3>
                <span class="team-count label">{here} / {members.length}</span>
              </div>
              {members.length === 0 ? (
                <p class="empty-team">No players yet.</p>
              ) : (
                <ul class="cards">
                  {members.map((p) => {
                    const isIn = !!checkedIn[p.id];
                    const locked = !isAdmin && isDiscord && snap.you.rosterId !== p.id;
                    return (
                      <li key={p.id}>
                        <button
                          class={`tile ${isIn ? "in" : ""} ${selectedId === p.id ? "sel" : ""} ${locked ? "locked" : ""}`}
                          onClick={() => onTile(p.id)}
                          aria-pressed={selectedId === p.id}
                          aria-label={`${p.name}, ${isIn ? "checked in" : "not checked in"}`}
                        >
                          <span class="tile-art">
                            <Avatar name={p.name} url={p.avatarUrl} />
                            {isIn && <span class="badge" aria-hidden="true">✓</span>}
                          </span>
                          <span class="tile-name">{p.name}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          );
        })}
      </div>

      <div class="lockin">
        <p class="hint muted">{hint}</p>
        {!isAdmin && (
          <>
            <button class={`lockin-btn ${selectedIn ? "done" : ""}`} onClick={lockIn} disabled={!selected || selectedIn}>
              {selectedIn ? "✓ Checked in" : "Check in"}
            </button>
            {selectedIn && <button class="undo" onClick={lockIn}>Undo check-in</button>}
          </>
        )}
      </div>
    </section>
  );
}
