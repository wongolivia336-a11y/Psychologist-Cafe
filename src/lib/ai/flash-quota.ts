import { createHmac, randomUUID } from "node:crypto";
import { isIP } from "node:net";
import { get, put, BlobPreconditionFailedError } from "@vercel/blob";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { costCny, flash, type DeepSeekMeter } from "./deepseek";

// One small ledger for the whole deployment. Each accepted turn needs one
// conditional write. Reserve before fetch, even if the visitor later cancels.
export const limits = { visitor: 10, network: 18, burst: 5, site: 50, microCny: 1_000_000 };
const counter = z.number().int().nonnegative();
const schema = z.object({
  day: z.string(), calls: counter, microCny: counter,
  visitors: z.record(counter),
  networks: z.record(z.object({ calls: counter, recent: z.array(counter) })),
});
type Ledger = z.infer<typeof schema>;
type Reason = "daily" | "network" | "busy" | "site" | "offline" | "length";

export class FlashLimit extends Error {
  constructor(readonly reason: Reason, readonly seconds = 60) { super(reason); }
  response(en: boolean) {
    const messages = {
      daily: ["今天的 10 次对话已用完，北京时间零点再聊。", "Your 10 daily replies reset at midnight in Beijing."],
      network: ["当前网络今天的对话次数已用完，北京时间零点重置。", "This network's daily allowance resets at midnight in Beijing."],
      busy: ["先歇一会儿，一分钟后再聊。", "Please try again in a minute."],
      site: ["今天的咖啡馆对话额度已用完，明天见。", "The café has reached its daily limit. See you tomorrow."],
      offline: ["暂时接不上这段对话，请稍后再试。", "The café is temporarily unavailable. Please try again later."],
      length: ["这段对话有点长了，换个新话题再试。", "This conversation is too long. Try starting a new one."],
    };
    return Response.json({ error: messages[this.reason][en ? 1 : 0], reason: this.reason }, {
      status: this.reason === "offline" ? 503 : this.reason === "length" ? 413 : 429,
      headers: { "Cache-Control": "private, no-store", "Retry-After": String(this.seconds) },
    });
  }
}

function dayAt(ms: number) {
  const beijing = ms + 8 * 3600_000;
  return { day: new Date(beijing).toISOString().slice(0, 10),
    reset: Math.ceil((86400_000 - beijing % 86400_000) / 1000) };
}

function book(previous: Ledger | undefined, now: number, visitor: string, network: string, price: number) {
  const { day, reset } = dayAt(now);
  if (previous && previous.day > day) throw new FlashLimit("offline");
  const state: Ledger = previous?.day === day ? previous :
    { day, calls: 0, microCny: 0, visitors: {}, networks: {} };
  const count = state.visitors[visitor] ?? 0;
  const bucket = state.networks[network] ?? { calls: 0, recent: [] };
  const recent = bucket.recent.filter(t => now - t < 60000);
  if (count >= limits.visitor) throw new FlashLimit("daily", reset);
  if (bucket.calls >= limits.network) throw new FlashLimit("network", reset);
  if (recent.length >= limits.burst) throw new FlashLimit("busy");
  if (state.calls >= limits.site || state.microCny + price > limits.microCny)
    throw new FlashLimit("site", reset);
  state.calls++;
  state.microCny += price;
  state.visitors[visitor] = count + 1;
  state.networks[network] = { calls: bucket.calls + 1, recent: [...recent, now] };
  return state;
}

const path = "quota/public-flash-v1.json";
async function commit(update: (old?: Ledger) => Ledger, signal: AbortSignal) {
  const abortSignal = AbortSignal.any([signal, AbortSignal.timeout(6000)]);
  for (let attempt = 0; attempt < 3; attempt++) {
    const file = await get(path, { access: "private", useCache: false, abortSignal });
    if (file && (file.statusCode !== 200 || !file.blob.etag)) throw new FlashLimit("offline");
    const previous = file ? schema.parse(await new Response(file.stream).json()) : undefined;
    const next = update(previous);
    try {
      await put(path, JSON.stringify(next), {
        access: "private", addRandomSuffix: false, abortSignal,
        ...(file ? { ifMatch: file.blob.etag } : { allowOverwrite: false }),
      });
      return;
    } catch (err) {
      // Another instance won. Read its latest counters before trying again.
      if (file && !(err instanceof BlobPreconditionFailedError)) throw err;
    }
  }
  throw new FlashLimit("busy");
}

export const cookie = "__Host-cafe-visit";
export function flashQuota(req: NextRequest, headers: Headers): DeepSeekMeter {
  return {
    async reserve(model, bytes, output) {
      const secret = process.env.CAFE_RECEIPT_SECRET?.trim();
      const ip = req.headers.get("x-vercel-forwarded-for")?.trim();
      if (model !== flash || !secret || !ip || !isIP(ip) ||
        !(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID)) throw new FlashLimit("offline");
      if (bytes > 32 * 1024) throw new FlashLimit("length");
      const now = Date.now();
      const { day, reset } = dayAt(now);
      const tag = (s: string) => createHmac("sha256", secret).update("cafe:quota:" + day + ":" + s).digest("base64url");
      const raw = req.cookies.get(cookie)?.value || "";
      const [id, sig] = raw.split(".");
      const fresh = !id || id.length !== 36 || tag("sign:" + id) !== sig;
      const visitor = fresh ? randomUUID() : id;
      const network = tag("ip:" + ip);
      // No IP, cookie, message text or provider secret enters the store.
      const prompt = bytes + 512;
      const price = Math.ceil(costCny(flash, { prompt_tokens: prompt, prompt_cache_hit_tokens: 0,
        prompt_cache_miss_tokens: prompt, completion_tokens: output }, true) * 1e6);
      try {
        await commit(old => book(old, now, tag("id:" + visitor), network, price), req.signal);
      } catch (err) {
        if (err instanceof FlashLimit) throw err;
        throw new FlashLimit("offline");
      }
      if (fresh) headers.append("Set-Cookie", cookie + "=" + visitor + "." + tag("sign:" + visitor)
        + "; Path=/; HttpOnly; SameSite=Lax; Secure; Max-Age=" + reset);
    },
  };
}
