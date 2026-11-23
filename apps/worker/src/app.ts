import type { Env } from "./auth";
import { handleAuth } from "./discord";
import { basePath, gate } from "./gate";
import { effectiveConfig, tournaments } from "./tournaments";

export { registerTournaments } from "./tournaments";

export { EventRoom } from "./event-room";
export { LimiterRoom } from "./limiter";

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "cache-control": "no-store" } });

export const app = {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const base = basePath(env);

    // strip the base path, then route
    let rel = url.pathname;
    if (base) {
      if (rel === base) return Response.redirect(`${url.origin}${base}/${url.search}`, 302);
      if (!rel.startsWith(`${base}/`)) return new Response("Not found", { status: 404 });
      rel = rel.slice(base.length);
    }
    const inner = new Request(new URL(rel + url.search, url.origin), request);

    const blocked = await gate(inner, env, base);
    if (blocked) return blocked;

    const auth = await handleAuth(inner, env, fetch, base);
    if (auth) return auth;

    if (rel === "/api/tournaments")
      return json({ tournaments: Object.values(tournaments).map((t) => ({ slug: t.slug, name: t.name })) });

    const parts = rel.split("/").filter(Boolean);
    if (parts[0] === "t" && parts[1]) {
      const slug = parts[1];
      if (!effectiveConfig(env, slug)) return json({ error: "unknown tournament" }, 404);
      if (!["config", "state", "ws"].includes(parts[2] ?? "")) return json({ error: "not found" }, 404);
      const stub = env.EVENT_ROOM.get(env.EVENT_ROOM.idFromName(slug));
      const headers = new Headers(inner.headers);
      headers.set("x-slug", slug);
      return stub.fetch(new Request(inner, { headers }));
    }

    // everything else is the website
    return env.ASSETS.fetch(inner);
  },
} satisfies ExportedHandler<Env>;
