import type { ChatMessage } from "./contract";
import { sceneTurns, sharedAccount } from "./perspective";
import { asksForSource, refersToFacts, isCorrection } from "./intent";

// Keep both ends of a long message. A user may put the request before the story.
export function excerpt(text: string, max: number) {
  const chars = [...text];
  if (chars.length <= max) return text;
  const head = Math.floor(max * .55);
  return chars.slice(0, head).join("") + "…" + chars.slice(head + 1 - max).join("");
}

// history() has already removed forged replies and superseded interpretations.
// Keep the first account, an amendment, the last user contribution and the
// previous reply: short objections often refer to the assistant's actual words.
export function compactHistory(chat: ChatMessage[]) {
  const users = chat.filter(m => m.role === "user" && !asksForSource(m.content)
    && (!refersToFacts(m.content) || isCorrection(m.content)));
  const scene = sceneTurns(users);
  const keep = new Set([
    users[0], scene[0], users.slice().reverse().find(m => isCorrection(m.content)),
    ...users.slice(-2), chat.slice().reverse().find(m => m.role === "assistant"),
  ]);
  return chat.filter(m => keep.has(m)).map(m => ({
    role: m.role,
    content: excerpt(m.content, m.role === "assistant" ? 120 : 240),
  }));
}

// A receipt authenticates a prior assistant message, not the truth of its
// interpretation. Put the speaker's own updates next to the new question,
// keeping them in a user message, never in the trusted system prompt.
export function speakerRecord(prior: ChatMessage[], current: string, en: boolean, direction: string) {
  // Historical imperatives aren't outstanding tasks. This projection is
  // model-only: factual lookup still has the exact original text.
  prior = prior.flatMap(m => {
    if (m.role === "assistant") return [m];
    const content = sharedAccount(m.content);
    return content ? [{ ...m, content }] : [];
  });
  const suffix = direction ? "\n[" + direction + "]" : "";
  if (!prior.length) return [{ role:"user" as const, content:current + suffix }];

  // Join consecutive user turns after a hand-off or a correction. If
  // there is a signed reply, put an abbreviated account *after* it so
  // that guessed details never get the last word.
  const boundary = prior.map(m => m.role).lastIndexOf("assistant") + 1;
  const retained = prior.slice(0, boundary);
  const account = sceneTurns(retained);
  const amendment = account.slice().reverse().find(m => isCorrection(m.content));
  const pinned = new Set([account[0], amendment, account.at(-1)]);
  const record = [
    ...account.filter(m => pinned.has(m)).map(m => ({...m, content: excerpt(m.content, 140)})),
    ...prior.slice(boundary),
  ].map((m, i) => {
    const label = isCorrection(m.content) ? (en ? "Speaker’s updated facts" : "对方确认的最新事实")
      : i === 0 ? (en ? "Initial message" : "起初的话") : (en ? "Update" : "后来补充");
    return label + " · " + m.content;
  });
  record.push((en ? "Current message" : "本轮唯一待答") + " · " + current);
  return [...retained, {role: "user" as const, content:record.join("\n") + suffix}];
}
