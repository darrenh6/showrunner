import {
  type Action,
  type Actor,
  type EditableConfig,
  type Profile,
  type PublicConfig,
  type RoomState,
  type TournamentConfig,
  EditableConfigSchema,
  applyEditable,
  editableOf,
  formatIssues,
  initialState,
  publicConfig,
  reconcileState,
  discordAvatarUrl,
  reduce,
  scores,
} from "@showrunner/core";
import { type Env, resolveActor } from "./auth";
import { refreshProfiles } from "./avatars";
import { getSessionUser } from "./discord";
import { applyAuthMode, authModeProblem, effectiveConfig, tournaments } from "./tournaments";

type Incoming =
  | Action
  | { type: "setConfig"; config: unknown }
  | { type: "resetConfig" }
  | { type: "refreshAvatars" }
  | { type: "setRequireDiscord"; value: boolean | null };

type Server =
  | {
      type: "state";
      state: RoomState;
      scores: Record<string, number>;
      you: Actor;
      config: PublicConfig;
      // admin only
      editable?: EditableConfig;
      // an edited copy is overriding the file
      customized: boolean;
      // admin only
      avatars?: { botConfigured: boolean; urls: Record<string, string> };
      // admin only. discord must be set up before it can be required
      discordConfigured?: boolean;
    }
  | { type: "error"; error: string };

// one per slug. owns state and fans out over websockets
export class EventRoom implements DurableObject {
  private state: RoomState | null = null;
  // undefined = not loaded, null = none saved
  private override: EditableConfig | null | undefined;
  private profiles: Record<string, Profile> | undefined;
  // undefined = not loaded, null = follow the config
  private requireDiscord: boolean | null | undefined;

  constructor(private ctx: DurableObjectState, private env: Env) {}

  private async load(): Promise<RoomState> {
    this.state ??= (await this.ctx.storage.get<RoomState>("state")) ?? initialState();
    return this.state;
  }

  private slug(): string | undefined {
    return this.ctx.storage.kv.get<string>("slug");
  }

  // file config plus the dev auth override
  private base(): TournamentConfig | undefined {
    const slug = this.slug();
    return slug ? effectiveConfig(this.env, slug) : undefined;
  }

  private async loadOverride(): Promise<EditableConfig | null> {
    if (this.override === undefined) {
      const stored = await this.ctx.storage.get<unknown>("config");
      const parsed = stored ? EditableConfigSchema.safeParse(stored) : null;
      this.override = parsed?.success ? parsed.data : null;
    }
    return this.override;
  }

  private async loadProfiles(): Promise<Record<string, Profile>> {
    this.profiles ??= (await this.ctx.storage.get<Record<string, Profile>>("profiles")) ?? {};
    return this.profiles;
  }

  private async saveProfiles(p: Record<string, Profile>): Promise<void> {
    this.profiles = p;
    await this.ctx.storage.put("profiles", p);
  }

  // needs DISCORD_BOT_TOKEN
  private async refreshAvatars(force: boolean): Promise<string[]> {
    const cfg = await this.config();
    if (!cfg || cfg.auth.provider !== "discord") return [];
    if (!this.env.DISCORD_BOT_TOKEN) return force ? ["You haven't set a Discord bot token on the server."] : [];
    const ids = cfg.roster.flatMap((r) => (r.discordId ? [r.discordId] : []));
    const { profiles, errors, fetched } = await refreshProfiles(this.env.DISCORD_BOT_TOKEN, ids, await this.loadProfiles(), { force });
    if (fetched) {
      await this.saveProfiles(profiles);
      await this.broadcast();
    }
    return errors;
  }

  private async loadRequireDiscord(): Promise<boolean | null> {
    this.requireDiscord ??= (await this.ctx.storage.get<boolean>("requireDiscord")) ?? null;
    return this.requireDiscord;
  }

  // edited copy if any, else the file, plus the sign-in switch
  private async config(): Promise<TournamentConfig | undefined> {
    const base = this.base();
    if (!base) return undefined;
    const edited = await this.loadOverride();
    return applyAuthMode(edited ? applyEditable(base, edited) : base, await this.loadRequireDiscord());
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const slug = request.headers.get("x-slug") ?? "";
    if (!tournaments[slug]) return new Response("unknown tournament", { status: 404 });
    this.ctx.storage.kv.put("slug", slug);
    // live config, so edited discord ids count
    const actor = await resolveActor(this.env, (await this.config())!, request);

    await this.rememberSignedInAvatar(request);

    if (request.headers.get("Upgrade") === "websocket") {
      const pair = new WebSocketPair();
      const [client, server] = [pair[0], pair[1]];
      this.ctx.acceptWebSocket(server);
      server.serializeAttachment(actor);
      server.send(JSON.stringify(await this.snapshot(actor)));
      return new Response(null, { status: 101, webSocket: client });
    }
    const snap = await this.snapshot(actor);
    return Response.json(url.pathname.endsWith("/config") ? snap.config : snap);
  }

  // no bot token: avatars are learned at sign-in
  private async rememberSignedInAvatar(request: Request): Promise<void> {
    const user = await getSessionUser(this.env, request);
    const cfg = await this.config();
    if (!user || !cfg || cfg.auth.provider !== "discord" || !cfg.roster.some((r) => r.discordId === user.id)) return;
    const profiles = await this.loadProfiles();
    const have = profiles[user.id];
    if (have && (have.source === "bot" || Date.now() - have.fetchedAt < 60 * 60 * 1000)) return;
    await this.saveProfiles({
      ...profiles,
      [user.id]: { name: user.name, avatarUrl: discordAvatarUrl(user.id, user.avatar), fetchedAt: Date.now(), source: "login" },
    });
  }

  private async snapshot(actor: Actor): Promise<Extract<Server, { type: "state" }>> {
    const cfg = (await this.config())!;
    const state = await this.load();
    const profiles = await this.loadProfiles();
    const isAdmin = actor.role === "admin";
    return {
      type: "state",
      state,
      scores: scores(cfg, state),
      you: actor,
      // avatars only while discord is on
      config: publicConfig(cfg, cfg.auth.provider === "discord" ? profiles : {}),
      editable: isAdmin ? editableOf(cfg) : undefined,
      customized: !!(await this.loadOverride()),
      avatars: isAdmin
        ? {
            botConfigured: !!this.env.DISCORD_BOT_TOKEN,
            urls: Object.fromEntries(Object.entries(profiles).flatMap(([id, p]) => (p.avatarUrl ? [[id, p.avatarUrl]] : []))),
          }
        : undefined,
      discordConfigured: isAdmin ? !!(this.env.DISCORD_CLIENT_ID && this.env.DISCORD_CLIENT_SECRET && this.env.SESSION_SECRET) : undefined,
    };
  }

  private async broadcast(): Promise<void> {
    for (const peer of this.ctx.getWebSockets()) {
      const you = peer.deserializeAttachment() as Actor;
      peer.send(JSON.stringify(await this.snapshot(you)));
    }
  }

  private fail(ws: WebSocket, error: string): void {
    ws.send(JSON.stringify({ type: "error", error } satisfies Server));
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (typeof message !== "string") return;
    let msg: Incoming;
    try {
      msg = JSON.parse(message) as Incoming;
    } catch {
      return this.fail(ws, "invalid json");
    }
    const actor = ws.deserializeAttachment() as Actor;

    if (msg.type === "setRequireDiscord") {
      if (actor.role !== "admin") return this.fail(ws, "Only an admin can do that.");
      const value = msg.value === null ? null : msg.value === true;
      const problem = authModeProblem(this.env, value);
      if (problem) return this.fail(ws, problem);
      this.requireDiscord = value;
      if (value === null) await this.ctx.storage.delete("requireDiscord");
      else await this.ctx.storage.put("requireDiscord", value);
      await this.broadcast();
      // drop sockets so identities are redone under the new mode
      for (const peer of this.ctx.getWebSockets()) peer.close(1012, "sign-in mode changed");
      return;
    }

    if (msg.type === "refreshAvatars") {
      if (actor.role !== "admin") return this.fail(ws, "Only an admin can do that.");
      const errors = await this.refreshAvatars(true);
      if (errors.length) this.fail(ws, errors.slice(0, 5).join("\n"));
      return;
    }

    if (msg.type === "setConfig" || msg.type === "resetConfig") {
      if (actor.role !== "admin") return this.fail(ws, "Only an admin can do that.");
      if (msg.type === "setConfig") {
        const parsed = EditableConfigSchema.safeParse(msg.config);
        if (!parsed.success) return this.fail(ws, formatIssues(parsed.error));
        this.override = parsed.data;
        await this.ctx.storage.put("config", parsed.data);
      } else {
        this.override = null;
        await this.ctx.storage.delete("config");
      }
      const cfg = (await this.config())!;
      this.state = reconcileState(cfg, await this.load());
      await this.ctx.storage.put("state", this.state);
      await this.broadcast();
      // fetch avatars for new ids in the background
      this.ctx.waitUntil(this.refreshAvatars(false).catch(() => []));
      return;
    }

    const cfg = await this.config();
    if (!cfg) return;
    const result = reduce(cfg, await this.load(), msg, actor);
    if (!result.ok) return this.fail(ws, result.error);
    this.state = result.state;
    await this.ctx.storage.put("state", result.state);
    await this.broadcast();
  }

  webSocketClose(ws: WebSocket, code: number): void {
    ws.close(code, "closed");
  }
}
