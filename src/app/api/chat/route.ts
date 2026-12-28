import { timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";
import { requestSchema } from "@/lib/ai/contract";
import { CompletionUnavailable } from "@/lib/ai/chat-completions";
import { runTurn } from "@/lib/ai/agent";
import { getPersona } from "@/lib/personas";
import { checkLimit, clientIp, limitResponse } from "@/lib/ratelimit";
import { flashQuota, FlashLimit } from "@/lib/ai/flash-quota";
import { provider, publicFlash } from "@/lib/ai/provider";
import { prepareEmbedded } from "@/lib/ai/embedded";
import { useJev } from "@/lib/ai/reading";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Private server-to-server access only. Never ship either secret to the browser.
function privateAccess(req: NextRequest) {
  const token = process.env.CAFE_DEEPSEEK_ACCESS_TOKEN?.trim();
  if (!token || token.length < 32 || token === process.env.DEEPSEEK_API_KEY?.trim()) return false;
  const expected = Buffer.from("Bearer " + token);
  const actual = Buffer.from(req.headers.get("authorization") ?? "");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export async function POST(req: NextRequest) {
  const personal = req.headers.get("x-cafe-billing") === "personal";
  const auth = req.headers.get("authorization");
  const personalKey = personal ? auth?.match(/^Bearer (sk-[a-zA-Z0-9_-]{16,160})$/)?.[1] : undefined;
  if (personal && (!publicFlash() || !personalKey || personalKey === process.env.DEEPSEEK_API_KEY?.trim())) {
    return Response.json({ error: "请检查个人 DeepSeek 密钥。", reason: "personal" }, { status: 401 });
  }
  // An incomplete personal request must not silently spend the café's allowance.
  if (publicFlash() && auth && !personal) return new Response(null, { status: 403 });
  const engine = personal ? "deepseek" : provider();
  const shared = publicFlash() && engine === "deepseek" && !personal;
  if (shared || personal) {
    // No browser secrets. Same-origin checks limit casual cross-site use.
    const site = req.headers.get("sec-fetch-site");
    const origin = req.headers.get("origin");
    if ((site && site !== "same-origin") || (origin && origin !== "https://" + req.headers.get("host")))
      return new Response(null, { status: 403 });
  }
  if (engine === "deepseek" && !publicFlash() && !privateAccess(req)) {
    return Response.json({ error: "仅限授权访问。" }, { status: 403 });
  }
  const body = await req.json().catch(() => null);
  if (body?.warm === true && Object.keys(body).length === 1) {
    if (req.headers.get("sec-fetch-site") !== "same-origin") return new Response(null, { status: 403 });
    if (provider() !== "embedded") return new Response(null, { status: 204 });
    try {
      await prepareEmbedded();
      return new Response(null, { status: 204 });
    } catch {
      return new Response(null, { status: 503 });
    }
  }
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) return Response.json({ error: "请检查这次发言的内容。" }, { status: 400 });
  const input = parsed.data;
  const persona = getPersona(input.personaId);
  if (!persona) return Response.json({ error: "找不到这个视角。" }, { status: 404 });

  if (engine === "deepseek" && !publicFlash()) {
    const limit = await checkLimit("deepseek", clientIp(req.headers));
    if (!limit.ok) return limitResponse(limit);
  }
  if (personal && !(await checkLimit("chat", clientIp(req.headers))).ok) {
    return new FlashLimit("busy").response(input.language === "en");
  }
  const paid = (engine && engine !== "llama.cpp") || process.env.VOYAGE_API_KEY || useJev();
  const allowRemote = async () => engine === "deepseek" || !paid || (await checkLimit("chat", clientIp(req.headers))).ok;

  const cancel = new AbortController();
  const signal = AbortSignal.any([req.signal, cancel.signal]);
  const encoder = new TextEncoder();
  const headers = new Headers({
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "private, no-store, no-transform",
    "X-Accel-Buffering": "no",
  });
  const meter = shared ? flashQuota(req, headers) : undefined;
  // Allow the exact prompt to be metered before sending the HTTP status
  // and cookie. Recall, quiet turns and source lookups never reach the meter.
  let release!: (error?: FlashLimit) => void;
  const ready = new Promise<FlashLimit | undefined>(resolve => { release = resolve; });
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let started = false;
      function send(event: string, data: unknown) {
        if (event === "text") started = true;
        release();
        if (!signal.aborted) controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      }
      try {
        await runTurn(persona, input, signal, ({ event, data }) => send(event, data), { allowRemote, meter, personalKey });
      } catch (error) {
        if (error instanceof FlashLimit) {
          release(error);
          return;
        }
        if (error instanceof CompletionUnavailable && !signal.aborted) {
          const { code, status } = error;
          const partial = started && ["missing_end", "output_limit", "invalid_frame", "stream_read", "deadline"].includes(code);
          const en = input.language === "en";
          console.error("[chat]", engine, code, status ?? "-", started ? "streaming" : "before_text");
          if (partial) {
            send("error", { partial: true, message: code === "output_limit"
              ? (en ? "Reply reached its limit. The completed sentences are still here." : "这次回答到了长度上限，已保留说完的部分。")
              : (en ? "Reply interrupted. The completed sentences are still here." : "回答中断，已保留说完的部分。") });
            return;
          }
        }
        if (personal && !signal.aborted) {
          send("error", { message: input.language === "en" ? "Personal Flash call failed. Check your key and balance." : "个人 Flash 调用失败，请检查密钥和余额。" });
          return;
        }
        if (!signal.aborted) {
          if (!(error instanceof CompletionUnavailable)) console.error("[chat]", "unexpected", started ? "streaming" : "before_text");
          send("error", { message: input.language === "en" ? "The reply was interrupted. Please try again." : "这句话没接上，可以再试一次。" });
        }
      } finally {
        release();
        if (!cancel.signal.aborted) controller.close();
      }
    },
    cancel() { cancel.abort(); },
  });
  if (shared) {
    const error = await ready;
    if (error) return error.response(input.language === "en");
  }
  return new Response(stream, { headers });
}
