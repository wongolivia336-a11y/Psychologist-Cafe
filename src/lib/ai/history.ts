import { createHmac } from "node:crypto";
import type { Guest } from "../guests";
import type { TurnInput } from "./contract";
import { recentTurns } from "../chat-context";
import { currentMessage } from "../prompt";

// Authenticate past replies without a chat database. Scope receipts to a single persona.
export function signReply(guest: Guest, text: string) {
  const secret = process.env.ANTHROPIC_API_KEY;
  if (!secret) return;
  const key = createHmac("sha256", secret).update("cafe:reply-receipt:v1").digest();
  return createHmac("sha256", key).update(`${guest.id}:${text.trim()}`).digest("base64url");
}

export function history(guest: Guest, input: TurnInput) {
  const turns = recentTurns(input.messages, ({ receipt, content }) =>
    Boolean(receipt && signReply(guest, content) === receipt));
  // Rebuild the opening from the menu, never from a browser-supplied assistant message.
  return [
    { role: "user" as const, content: "我刚刚坐下。" },
    { role: "assistant" as const, content: guest.openings[input.topic] },
    ...turns,
    { role: "user" as const, content: currentMessage(input) },
  ];
}
