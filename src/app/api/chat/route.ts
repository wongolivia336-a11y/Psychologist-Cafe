import type { NextRequest } from "next/server";
import { requestSchema } from "@/lib/ai/contract";
import { runTurn, routeTurn } from "@/lib/ai/agent";
import { getPersona } from "@/lib/personas";
import { checkLimit, clientIp, limitResponse } from "@/lib/ratelimit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const parsed = requestSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "请检查这次发言的内容。" }, { status: 400 });
  const input = parsed.data;
  const persona = getPersona(input.personaId);
  if (!persona) return Response.json({ error: "没有找到这张桌子。" }, { status: 404 });
  const guest = persona;

  const route = routeTurn(input);
  if (route !== "crisis" && route !== "quiet") {
    const limit = await checkLimit("chat", clientIp(req.headers));
    if (!limit.ok) return limitResponse(limit);
  }

  const cancel = new AbortController();
  const signal = AbortSignal.any([req.signal, cancel.signal]);
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      function send(event: string, data: unknown) {
        if (!signal.aborted) controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      }
      try {
        await runTurn(guest, input, signal, ({ event, data }) => send(event, data), route);
      } catch (error) {
        if (!signal.aborted) {
          console.error("[chat]", error instanceof Error ? error.name : "failed");
          send("error", { message: "这句话没接上，可以再试一次。" });
        }
      } finally {
        if (!cancel.signal.aborted) controller.close();
      }
    },
    cancel() { cancel.abort(); },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "private, no-store, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
