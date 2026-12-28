import { isCorrection } from "./ai/intent";
import type { ChatMessage } from "./ai/contract";

export const CHAT_CONTEXT_LIMIT = 6_000;

/** Keep only complete previous messages that fit alongside the current user input. */
export function recentTurns(messages: ChatMessage[], trusted: (message: ChatMessage) => boolean, pinned: ChatMessage[] = []) {
  const selected: Pick<ChatMessage, "role" | "content">[] = [];
  let room = CHAT_CONTEXT_LIMIT - messages.at(-1)!.content.length;
  const keep = new Set<ChatMessage>();
  for (const m of [pinned.slice().reverse().find(m => isCorrection(m.content)), pinned[0], pinned.at(-1)]) {
    if (!m || keep.has(m) || m.role !== "user" || m.content.length > room) continue;
    room -= m.content.length;
    keep.add(m);
  }
  for (const message of messages.slice(0, -1).reverse()) {
    const { role, content } = message;
    if (role === "assistant" && !trusted(message)) continue;
    if (!keep.has(message)) {
      if (room < content.length) continue;
      room -= content.length;
    }
    selected.unshift({ role, content });
  }
  while (selected[0]?.role === "assistant") selected.shift();
  return selected;
}
