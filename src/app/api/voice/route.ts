import { voices, type Voice } from "@/lib/voice/voices";
import { z } from "zod";

export const runtime = "nodejs";
const request = z.object({
  voice: z.string().refine(id => Object.hasOwn(voices, id)),
  text: z.string().trim().min(1).max(240),
}).strict();

export async function POST(req: Request) {
  const port = Number(process.env.CAFE_TTS_PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65535) return new Response(null, { status: 503 });
  if (!req.headers.get("content-type")?.startsWith("application/json") || req.headers.get("sec-fetch-site") === "cross-site")
    return new Response(null, { status: 403 });
  const incoming = request.safeParse(await req.json().catch(() => null));
  if (!incoming.success) return new Response(null, { status: 400 });
  const { voice, text } = incoming.data;
  const { sid, speed, model } = voices[voice as Voice];
  try {
    const response = await fetch("http://127.0.0.1:" + port + "/speak", {
      method: "POST", redirect: "error", cache: "no-store",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, sid, speed, model }),
      signal: AbortSignal.any([req.signal, AbortSignal.timeout(24000)]),
    });
    if (response.ok && response.headers.get("content-type") === "audio/wav") {
      return new Response(response.body, { headers: { "Content-Type": "audio/wav", "Cache-Control": "private, no-store" } });
    }
  } catch { /* The client can still use the device voice. */ }
  return new Response(null, { status: 502 });
}
