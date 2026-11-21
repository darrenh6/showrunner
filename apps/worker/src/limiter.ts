const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILS = 5;

interface Record { count: number; first: number }

// one per visitor address. blocks after MAX_FAILS wrong attempts within WINDOW_MS
// paths: /check, /fail (record a miss), /ok (clear)
export class LimiterRoom implements DurableObject {
  constructor(private ctx: DurableObjectState) {}

  async fetch(request: Request): Promise<Response> {
    const action = new URL(request.url).pathname;
    const now = Date.now();
    let rec = await this.ctx.storage.get<Record>("r");
    if (rec && now - rec.first > WINDOW_MS) rec = undefined;

    if (action === "/fail") {
      rec = rec ? { count: rec.count + 1, first: rec.first } : { count: 1, first: now };
      await this.ctx.storage.put("r", rec);
    } else if (action === "/ok") {
      rec = undefined;
      await this.ctx.storage.delete("r");
    }

    const blocked = !!rec && rec.count >= MAX_FAILS;
    return Response.json({ blocked, retryAfter: blocked ? Math.ceil((rec!.first + WINDOW_MS - now) / 1000) : 0 });
  }
}
