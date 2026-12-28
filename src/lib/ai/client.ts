import type { StreamEvent, TurnInput } from "./contract";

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
        if (event.event === "error") throw new Error(event.data.message);
        receive(event);
        if (event.event === "done") return;
      }
    }
    throw new Error("连接中断了，请再试一次。");
  } finally {
    reader.releaseLock();
  }
}

export async function ask(input: TurnInput, signal: AbortSignal, receive: (event: StreamEvent) => void) {
  const response = await fetch("/api/chat", {
    method: "POST", signal, headers: { "content-type": "application/json" }, body: JSON.stringify(input),
  });
  if (!response.ok || !response.body) {
    const err = await response.json().catch(() => ({}));
    if (err.reason && typeof err.error === "string") throw new Error(err.error);
    throw new Error(input.language === "en" ? "Could not send that message. Please try again." : err.error || "连接中断了，请再试一次。");
  }
  return readEvents(response.body, receive).catch(error => {
    if (input.language === "en" && !signal.aborted) throw new Error("Connection interrupted. Please try again.");
    throw error;
  });
}
