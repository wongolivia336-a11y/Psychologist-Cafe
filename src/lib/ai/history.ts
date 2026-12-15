import { createHmac } from "node:crypto";
import type { Guest } from "../guests";
import type { TurnInput } from "./contract";
import { CHAT_CONTEXT_LIMIT } from "../chat-context";
import { currentMessage } from "../prompt";

// Authenticate past replies without a chat database. Scope receipts to a single persona.
export function signReply(guest: Guest, text: string) {
  const secret = process.env.ANTHROPIC_API_KEY;
  if (!secret) return;
  return createHmac("sha256", secret).update(`cafe:v1:${guest.id}:${text.trim()}`).digest("base64url");
}

export function history(guest: Guest, input: TurnInput) {
  const turns: { role: "user" | "assistant"; content: string }[] = [];
  let room = CHAT_CONTEXT_LIMIT - input.messages.at(-1)!.content.length;
  for (const message of input.messages.slice(0, -1).reverse()) {
    const { role, content, receipt } = message;
    if (role === "assistant" && (!receipt || signReply(guest, content) !== receipt)) continue;
    if (room < content.length) break;
    room -= content.length;
    turns.unshift({ role, content });
  }
  // The opening is reconstructed from the menu, never from an assistant message in the request.
  while (turns[0]?.role === "assistant") turns.shift();
  return [
    { role: "user" as const, content: "我刚刚坐下。" },
    { role: "assistant" as const, content: guest.openings[input.topic] },
    ...turns,
    { role: "user" as const, content: currentMessage(input) },
  ];
}
