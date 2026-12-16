import type { ChatMessage } from "./ai/contract";

export const CHAT_CONTEXT_LIMIT = 6_000;

/** Keep only complete previous messages that fit alongside the current user input. */
export function recentTurns(messages: ChatMessage[], trusted: (message: ChatMessage) => boolean) {
  const selected: Pick<ChatMessage, "role" | "content">[] = [];
  let room = CHAT_CONTEXT_LIMIT - messages.at(-1)!.content.length;
  for (const message of messages.slice(0, -1).reverse()) {
    const { role, content } = message;
    if (role === "assistant" && !trusted(message)) continue;
    if (room < content.length) break;
    room -= content.length;
    selected.unshift({ role, content });
  }
  while (selected[0]?.role === "assistant") selected.shift();
  return selected;
}
