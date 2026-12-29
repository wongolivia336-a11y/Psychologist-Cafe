import type { ChatMessage } from "./contract";
import { isFollowUp, sceneTurns, sharedAccount } from "./perspective";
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
    const label = isCorrection(m.content) ? (en ? "Speaker’s correction" : "对方更正")
      : i === 0 ? (en ? "Initial message" : "起初的话") : (en ? "Update" : "后来补充");
    return label + " · " + m.content;
  });
  record.push((en ? "Current message" : "本轮唯一待答") + " · " + current);
  return [...retained, {role: "user" as const, content:record.join("\n") + suffix}];
}

// A new piece of first-person testimony can be read on its own. A short
// reply, dispute, or request to elaborate still needs the other side.
function freshDetail(text: string) {
  if (/[?？]|你|上句|刚才|之前|同意|接着|照你|\b(?:you|your|agree|earlier|previous)\b/i.test(text)
      || isFollowUp(text)) return false;
  return /^(?:补充|补一句|还有个细节|后来|其实|原来|当时|那时|刚刚|one more thing\b|it turns out\b)/i.test(text)
    || /^(?:我|他|她|它).{8,}[。！]$|^(?:i|we|my|he|she|they)\b.{12,}[.!]$/i.test(text);
}

// Classify the framing, not the truth of an entire message. The speaker may
// switch from a real event to a counterfactual within the same sentence.
export function hasSupposition(text: string) {
  return /假如|假设|假使|设想|如果|(?<!主|重|需)要是|倘若|万一|打个比方|(?:^|\b)(?:what if|if |imagine |suppos(?:e|ing) |hypothetically\b)/i.test(text);
}

// A bare correction can supersede one quantity even without repeating its
// subject. Only accept an explicit correction + a single standalone value in
// the first clause. A different unit or competing antecedents stay unresolved.
// Never rewrite saved messages, quotes used for recall, or signed model replies.
const numeral = /(?:[0-9]+(?:\.[0-9]+)?|[零〇一二两三四五六七八九十百千万亿半]+)/u.source;
const quantity = new RegExp("^" + numeral + /\s*([\p{Script=Han}]{1,4}|[a-z]{1,14})(?=$|[。！!；;\n]|\.(?:\s|$))/u.source, "iu");

function applyRevision(prior: ChatMessage[], text: string, en: boolean) {
  const value = text.trim().replace(/^(?:(?:更正(?:一下)?|纠正一下|我说错了|说错了|不对)[，,:：\s]*(?:应(?:该)?是|是)?|(?:correction|i meant|actually)\b[:,\s]*(?:it (?:was|is) )?)/i, "");
  if (value === text.trim()) return;
  const match = quantity.exec(value);
  if (!match) return;
  const unit = match[1];
  const pattern = new RegExp(numeral + "\\s*" + unit + (/[a-z]/i.test(unit) ? "\\b" : ""), "giu");
  const candidates = sceneTurns(prior).flatMap(line =>
    [...line.content.matchAll(pattern)].map(hit => ({line, hit})));
  if (candidates.length !== 1) return;
  const {line, hit} = candidates[0];
  if (hasSupposition(line.content) || /[「“"]/.test(line.content) || hit[0] === match[0]) return;
  const rest = line.content.slice(hit.index + hit[0].length);
  if (/^[0-9零〇一二两三四五六七八九十百千万亿半]/.test(rest)) return;
  line.content = line.content.slice(0, hit.index) + (en ? "[value corrected below]" : "〔数值见更正〕") + rest;
}

// Flash has room for the original testimony. Keep each user turn once, in
// order, with no splice through a negation. An authenticated reply may be
// needed for an objection, but must never be quoted as part of that account.
export function flashRecord(prior: ChatMessage[], current: string, en: boolean, direction: string) {
  const fresh = freshDetail(current);
  const projected: ChatMessage[] = [];
  for (const line of prior) {
    if (line.role === "assistant") {
      if (!fresh) projected.push(line);
      continue;
    }
    const content = sharedAccount(line.content);
    if (!content) continue;
    if (isCorrection(content)) applyRevision(projected, content, en);
    projected.push({role:"user",content});
  }
  if (isCorrection(current)) applyRevision(projected, current, en);

  const messages: ChatMessage[] = [];
  for (const m of projected) {
    if (m.role === "assistant") {
      if (messages.at(-1)?.role === "user") messages.push(m);
      continue;
    }
    const label = hasSupposition(m.content) ? (en ? "Contains a hypothetical" : "原话含假设")
      : isCorrection(m.content) ? (en ? "Correction" : "更正原话")
      : (en ? "Earlier message" : "先前原话");
    const line = label + " · " + m.content;
    const last = messages.at(-1);
    if (last?.role === "user") last.content += "\n" + line;
    else messages.push({role:"user", content:line});
  }
  const label = messages.length ? (en ? "Current message · " : "本轮唯一待答 · ") : "";
  const frame = hasSupposition(current)
    ? (en ? "A conditional premise is not a report of an event.\n" : "条件推演，假设部分未被报告为实际经历。\n")
    : "";
  const request = label + frame + current + (direction ? "\n[" + direction + "]" : "");
  const last = messages.at(-1);
  if (last?.role === "user") last.content += "\n" + request;
  else messages.push({role:"user", content:request});
  return messages;
}
