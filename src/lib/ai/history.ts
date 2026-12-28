import { isCorrection } from "./intent";
import { sceneTurns } from "./perspective";
import { createHmac } from "node:crypto";
import type { Guest } from "../guests";
import type { ChatMessage, TurnInput } from "./contract";
import { recentTurns } from "../chat-context";
import { currentMessage, turnStyle } from "../prompt";
import { receiptKey } from "./provider";
import { activeMessages } from "./context";

// A receipt contains only signed catalogue IDs. An empty list means no citation.
function mac(guest: Guest, text: string, payload: string) {
  const secret = receiptKey();
  if (!secret) return;
  const key = createHmac("sha256", secret).update("cafe:reply-receipt:v2").digest();
  return createHmac("sha256", key).update(JSON.stringify([guest.id, text.trim(), payload])).digest("base64url");
}

type Evidence = { cited: string[]; related: string[]; lookupOnly: boolean; recall?: boolean };

export function signReply(guest: Guest, text: string, cited: string[] = [], related: string[] = [], lookupOnly = false, recall?: boolean) {
  const payload = Buffer.from(JSON.stringify({ cited, related, lookupOnly, recall })).toString("base64url");
  const signature = mac(guest, text, payload);
  return signature && payload + "." + signature;
}

export function verifiedReadings(guest: Guest, message?: ChatMessage): Evidence | undefined {
  if (message?.role !== "assistant" || !message.receipt) return;
  const [payload, signature, ...extra] = message.receipt.split(".");
  if (!signature || extra.length || signature !== mac(guest, message.content, payload)) return;
  return JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
}

export function history(guest: Guest, input: TurnInput) {
  // A correction invalidates the model's assumptions. Keep the speaker's
  // account, not generated interpretations that the next turn may echo.
  const { correction } = turnStyle(guest, input);
  const active = activeMessages(input.messages);
  const revised = active.reduce((last, m, i) =>
    i > 0 && m.role === "user" && isCorrection(m.content) ? i : last, -1);
  const turns = recentTurns(active, message =>
    !correction && active.indexOf(message) > revised && verifiedReadings(guest, message)?.lookupOnly === false,
    sceneTurns(active.slice(0, -1)));
  return [
    ...turns,
    { role: "user" as const, content: currentMessage(input) },
  ];
}
