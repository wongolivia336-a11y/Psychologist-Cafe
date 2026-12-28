import { changesTopic, asksPerspective, isFollowUp } from "./perspective";
import { recallFacts } from "./facts";
export { asksForSource } from "./intent";
export { isFollowUp } from "./perspective";
import { mentionedAuthors } from "../library";
import type { GuestId } from "../guests";
import type { ChatMessage, TurnInput } from "./contract";

// A request for interpretation with a source still needs a conversational turn.
export function refersToPreviousSource(text: string) {
  return /(?:刚才|上面|你说的|这句|这个观点|这个说法|这两种|that (?:point|idea|claim|quote)|what you (?:said|meant)|where (?:is|did) that)/i.test(text)
    && /出处|原话|原著|原文|哪本书|引用|来源|source|quote|cite|passage|from\b/i.test(text);
}

// Explicit requests for a stored fact are lookups. An LLM should never complete a
// personal record with a plausible-sounding detail that was not actually supplied.
export function memoryLookup(guest: GuestId, input: TurnInput) {
  return recallFacts(guest, input, activeMessages(input.messages));
}

// A new subject starts a new model context, without deleting the visible conversation.
export function activeMessages(messages: ChatMessage[]) {
  let start = 0;
  for (let i = 0; i < messages.length; i++) {
    const { role, content } = messages[i];
    if (role !== "user") continue;
    if (changesTopic(content)) start = i;
    if (mentionedAuthors(content).length && !asksPerspective(content) && !/我刚|刚才|之前|结合|如果是|怎么看这|上面|这件事|这个问题|这句话|我的情况|按他|换成/.test(content)) {
      start = i;
    }
  }
  return messages.slice(start);
}

export function exampleNumber(input: TurnInput) {
  if (!/举例|例子|举一例|再举|换个场景|example|another one/i.test(input.messages.at(-1)!.content)) return 0;
  let n = 0;
  for (const message of input.messages.slice().reverse()) {
    if (message.role !== "user") continue;
    if (!isFollowUp(message.content)) break;
    if (/举例|例子|举一例|再举|换个场景|example|another one/i.test(message.content)) n++;
  }
  return n;
}
