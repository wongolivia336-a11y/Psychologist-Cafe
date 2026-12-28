import type { StreamEvent, TurnInput } from "./contract";

export class PartialReplyError extends Error {}

// Handle split UTF-8 characters, split SSE frames, and interrupted connections.
export async function readEvents(body: ReadableStream<Uint8Array>, receive: (value: StreamEvent) => void) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let pending = "";
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      const frames = (pending + decoder.decode(value, { stream: true })).replace(/\r\n/g, "\n").split("\n\n");
      pending = frames.pop()!;
      for (const frame of frames) {
        const [name, payload] = frame.split("\n");
        if (!name.startsWith("event: ") || !payload?.startsWith("data: ")) continue;
        const event = { event: name.slice(7), data: JSON.parse(payload.slice(6)) } as StreamEvent;
        if (event.event === "error") {
          if (event.data.partial) throw new PartialReplyError(event.data.message);
          throw new Error(event.data.message);
        }
        receive(event);
        if (event.event === "done") return;
      }
    }
    throw new Error("连接中断了，请再试一次。");
  } finally {
    reader.releaseLock();
  }
}

// Only the live page holds the optional credential. Do not send it as part
// of the conversation, put it in storage, or expose a reader for it.
let personalKey = "";
export function setPersonalKey(value: string) {
  if (typeof window === "undefined") return false;
  const next = value.trim();
  if (next && (!window.isSecureContext || !/^sk-[a-zA-Z0-9_-]{16,160}$/.test(next))) return false;
  personalKey = next;
  return true;
}
export function hasPersonalKey() { return Boolean(personalKey); }

export async function ask(input: TurnInput, signal: AbortSignal, receive: (event: StreamEvent) => void) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  const personal = Boolean(personalKey);
  if (personal) {
    headers.authorization = "Bearer " + personalKey;
    headers["x-cafe-billing"] = "personal";
  }
  const response = await fetch("/api/chat", {
    method: "POST", signal, headers, mode: "same-origin", redirect: "error", cache: "no-store",
    body: JSON.stringify(input),
  });
  if (!response.ok || !response.body) {
    const err = await response.json().catch(() => ({}));
    if (err.reason === "personal") throw new Error(input.language === "en" ? "Check your personal DeepSeek API key." : err.error);
    if (err.reason && typeof err.error === "string") throw new Error(err.error);
    throw new Error(input.language === "en" ? "Could not send that message. Please try again." : err.error || "连接中断了，请再试一次。");
  }
  return readEvents(response.body, receive).catch(error => {
    if (error instanceof PartialReplyError) throw error;
    if (!personal && input.language === "en" && !signal.aborted) throw new Error("Connection interrupted. Please try again.");
    throw error;
  });
}
