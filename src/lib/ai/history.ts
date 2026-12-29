import { asksForSource, isCorrection, refersToFacts } from "./intent";
import { relatedTurns } from "./facts";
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
  const { correction, challenge } = turnStyle(guest, input);
  const active = activeMessages(input.messages);
  const revised = active.reduce((last, m, i) =>
    i > 0 && m.role === "user" && isCorrection(m.content) ? i : last, -1);
  // Keep pure lookups out of the generative transcript. Otherwise a
  // provenance question may read like a new topic to a small model.
  const conversation = active.filter((m, i) => i === active.length - 1 || m.role === "assistant"
    || isCorrection(m.content) || !(asksForSource(m.content) || refersToFacts(m.content)));
  const question = active.at(-1)!.content;
  const callback = /先前|之前|刚才|最初|当初|说回|开头|前面|上回|记得|earlier|at first|first (?:message|question)|remember|back to/i.test(question);
  const prior = active.slice(0,-1);
  const related = callback ? relatedTurns(guest.id, prior, question) : [];
  // A retracted claim can be the *object* of an explicit critique. Recover
  // only that seat's signed opening answer for this request, never for recall.
  const critique = challenge && /第一|起初|开头|最初|\b(?:initial|original|first)\b/i.test(question);
  const opening = critique ? prior.find(m => verifiedReadings(guest, m)?.lookupOnly === false) : undefined;
  const turns = recentTurns(conversation, message => critique ? message === opening :
    !correction && active.indexOf(message) > revised && verifiedReadings(guest, message)?.lookupOnly === false,
    related.length ? related : sceneTurns(prior));
  return [
    ...turns,
    { role: "user" as const, content: currentMessage(input) },
  ];
}
