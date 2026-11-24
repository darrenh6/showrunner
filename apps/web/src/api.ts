import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import { appUrl, goToLogin } from "./base";
import type { Action, Actor, EditableConfig, PublicConfig, RoomState } from "@showrunner/core";

export type { PublicConfig };

export interface Snapshot {
  state: RoomState;
  scores: Record<string, number>;
  you: Actor;
  // pushed to everyone when an admin edits the config
  config: PublicConfig;
  // admin only
  editable?: EditableConfig;
  // an edited copy overrides the file
  customized: boolean;
  // admin only
  avatars?: { botConfigured: boolean; urls: Record<string, string> };
  // admin only
  discordConfigured?: boolean;
}

export type Outgoing =
  | Action
  | { type: "setConfig"; config: unknown }
  | { type: "resetConfig" }
  | { type: "refreshAvatars" }
  | { type: "setRequireDiscord"; value: boolean | null };

export type Status = "connecting" | "live" | "offline";

// null when there are none, { error } when the server refuses (locked)
export async function fetchDefaultSlug(): Promise<string | null | { error: string }> {
  const fromUrl = new URLSearchParams(location.search).get("t");
  if (fromUrl) return fromUrl;
  try {
    const r = await fetch(appUrl("api/tournaments"));
    if (r.status === 401) { goToLogin(); return null; }
    if (!r.ok) return { error: (await r.text().catch(() => "")).trim().slice(0, 300) || `The server answered ${r.status}.` };
    const j = (await r.json()) as { tournaments: { slug: string }[] };
    return j.tournaments[0]?.slug ?? null;
  } catch {
    return { error: "Can't reach the server. Is it running?" };
  }
}

export interface SessionInfo {
  enabled: boolean;
  user: { id: string; name: string; avatarUrl?: string } | null;
}

export function useSession(): SessionInfo | null {
  const [s, setS] = useState<SessionInfo | null>(null);
  useEffect(() => {
    fetch(appUrl("auth/me")).then((r) => (r.status === 401 ? (goToLogin(), null) : r.json())).then((v) => v && setS(v)).catch(() => setS({ enabled: false, user: null }));
  }, []);
  return s;
}

export const signInUrl = () =>
  `${appUrl("auth/discord/login")}?return=${encodeURIComponent(location.pathname + location.search)}`;

const store = {
  get: (k: string) => { try { return localStorage.getItem(k) ?? ""; } catch { return ""; } },
  set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } },
};
export const identity = {
  player: () => store.get("th.player"),
  setPlayer: (v: string) => store.set("th.player", v),
  key: () => store.get("th.key"),
  setKey: (v: string) => store.set("th.key", v),
};

export function useRoom(slug: string, opts: { player?: string; key?: string }) {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [status, setStatus] = useState<Status>("connecting");
  const [lastError, setLastError] = useState("");
  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    let closed = false;
    let retry = 0;
    let timer: number | undefined;
    const connect = () => {
      setStatus("connecting");
      const qs = new URLSearchParams();
      if (opts.player) qs.set("player", opts.player);
      if (opts.key) qs.set("key", opts.key);
      const proto = location.protocol === "https:" ? "wss" : "ws";
      const ws = new WebSocket(`${proto}://${location.host}${appUrl(`t/${slug}/ws`)}?${qs}`);
      wsRef.current = ws;
      let opened = false;
      ws.onopen = () => { opened = true; retry = 0; setStatus("live"); };
      ws.onmessage = (e) => {
        const msg = JSON.parse(e.data);
        if (msg.type === "state") { setSnap(msg); setLastError(""); }
        else if (msg.type === "error") setLastError(msg.error);
      };
      ws.onclose = () => {
        if (closed) return;
        // never connected: the password cookie may have expired
        if (!opened) fetch(appUrl("api/tournaments")).then((r) => { if (r.status === 401) goToLogin(); }).catch(() => {});
        setStatus("offline");
        timer = window.setTimeout(connect, Math.min(1000 * 2 ** retry++, 10000));
      };
    };
    connect();
    return () => { closed = true; clearTimeout(timer); wsRef.current?.close(); };
  }, [slug, opts.player, opts.key]);

  const send = useCallback((a: Outgoing) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) wsRef.current.send(JSON.stringify(a));
  }, []);

  return { config: snap?.config ?? null, snap, status, send, lastError };
}
