/** Manual release check. Sends three real model requests and three source lookups. */
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import type { ChatMessage, Source, StreamEvent } from "../src/lib/ai/contract";
import { readEvents } from "../src/lib/ai/client";

const base = process.argv[2];
if (!base) throw Error("Pass the public deployment URL explicitly.");
const endpoint = new URL("/api/chat", base);
const { question } = JSON.parse(readFileSync("film/takes.json", "utf8")) as { question: string };
const seats = [
  ["merleau-ponty", "Phenomenology of Perception"],
  ["beauvoir", "The Ethics of Ambiguity"],
  ["zizek", "You May!"],
];

async function send(personaId: string, messages: ChatMessage[]) {
  const response = await fetch(endpoint, {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(50000),
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ language: "en", personaId, messages }),
  });
  assert(response.ok && response.body, "Chat HTTP " + response.status);
  let text = "";
  let sources: Source[] = [];
  let done: Extract<StreamEvent, { event: "done" }>["data"] | undefined;
  await readEvents(response.body, frame => {
    if (frame.event === "text") text += frame.data.text;
    if (frame.event === "sources") sources = frame.data;
    if (frame.event === "done") done = frame.data;
  });
  assert(done && text.trim());
  return { text, sources, done };
}

const replies = new Set<string>();
const failures: string[] = [];
for (const [id, work] of seats) {
  const user = { role: "user" as const, content: question };
  const { text, sources, done } = await send(id, [user]);
  const link = sources.find(s => s.title === work)?.sourcePage;
  const source = await send(id, [user, { role:"assistant", content:text, receipt:done.receipt },
    { role:"user", content:"What's the source?" }]);
  const traced = Boolean(done.receipt && link && source.done.mode === "local" &&
    source.sources.some(s => s.sourcePage === link));
  console.log({ id, mode:done.mode, provider:done.provider, text, work, link, traced });
  if (done.mode !== "live" || !done.provider || !traced) failures.push(id);
  replies.add(text);
}
assert.equal(replies.size, seats.length, "Duplicate answers across seats");
assert(!failures.length, "Missing live generation or source trail for " + failures.join(", "));
