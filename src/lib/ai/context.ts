import { asksForConcept, asksPerspective, changesTopic } from "./perspective";
import { mentionedAuthors } from "../library";
import { recallNotes } from "../notes";
import type { GuestId } from "../guests";
import type { ChatMessage, TurnInput } from "./contract";

export function asksForSource(text: string) {
  const q = text.trim().replace(/’/g, "'").replace(/[?？。.!！]+$/, "");
  if (/解释|为什么|你怎么看|举例|展开|分析|explain|why|apply|how does/i.test(q)) return false;
  if (/^(?:你说的|你刚才|刚刚|是你).{0,14}(?:原话|原文|哪本|出处|来源|引用)/.test(q)) return true;
  if (/^(?:这|那|刚才|上面|它们|两人|二者|分别|各自|这两|这几).{0,18}(?:哪[本篇部]|出处|出自|来源|原话|原文|哪一章)|^(?:原话吗|是原话吗|是出自哪|出自哪)/.test(q)) return true;
  if (/^(?:which (?:books|works|texts) (?:are|were) (?:those|these|they) from|where (?:are|did) (?:those|these|they) (?:from|come from)|sources|is that (?:a |an )?(?:direct |exact )?quote)$/i.test(q)) return true;
  if (/^(?:那|能说说|能告诉我|请问)?(?:出处|原文|在哪本书|哪本书|他在哪|她在哪|哪一章|这(?:句|个|段|出自)|从哪里|有出处|原著里|有来源)/.test(q)) {
    return /出处|原著|原文|哪本|哪一章|哪里写|出自|来源/.test(q);
  }
  return /^(?:(?:could you|can you|please) )?(?:which (?:book|chapter|work|essay)(?: (?:is that|is this|was that|was this)(?: from| in)?)?|(?:what(?:'s| is) (?:the|your) )?source(?: for (?:that|this))?|show (?:me )?(?:the )?(?:source|passage)|where (?:is (?:this|that) from|did (?:you|he|she) (?:read|say|write|find) (?:that|this)|does (?:that|this|it) come from|can i (?:read|find) (?:that|this|it)))(?: please)?$/i.test(q);
}

// A request for interpretation with a source still needs a conversational turn.
export function refersToPreviousSource(text: string) {
  return /(?:刚才|上面|你说的|这句|这个观点|这个说法|这两种|that (?:point|idea|claim|quote)|what you (?:said|meant)|where (?:is|did) that)/i.test(text)
    && /出处|原话|原著|原文|哪本书|引用|来源|source|quote|cite|passage|from\b/i.test(text);
}

export function isFollowUp(text: string) {
  const prompt = text.toLowerCase().trim().replace(/[.?!。！？]+$/, "");
  if (asksForSource(text) || asksPerspective(text) || asksForConcept(text)) return true;
  if (/^(?:(?:能不能|可以)?(?:换个问法|换个角度|重新提问)[吗呢吧]?|(?:(?:can|could) (?:we|you) )?(?:reframe (?:it|this|that)|ask (?:it|this|that) differently))$/i.test(prompt)) return true;
  if (/^[a-z]/.test(prompt)) return /^(?:(?:could you|can you|please) )?(?:another(?: one)?|give (?:me |us )?(?:an?|another|one more) example|(?:one more|another|an) example|why|how so|go on|tell me more|say more|explain(?: that)?|what do you mean|in (?:plain|simple) (?:english|words))(?:$|\s+(?:for that|is that|that|this|you|can|in|please|from|he|she|it|i|about that)\b)/i.test(prompt);
  if (mentionedAuthors(text).length || /关于|比方说|换个话题|我想聊/.test(text)) return false;
  if (/^(?:说得有点抽象|还是没懂|太抽象了?|再举|换个例子|换种说法|还有别的例子|再说具体点|换个场景)/.test(text)) return true;
  const rest = text.replace(/[\s，,？！？!。?]/g, "")
    .replace(/能不能|可不可以|怎么理解|什么意思|为什么|没听懂|不同的|说法|这个|这种|然后|还有|后来|刚才|可以|能否|具体|接着|继续|详细|一点|一个|比如|解释|展开|例子|举例|什么|怎么|换个|别的|另一种|日常|场景|人话|通俗|简单|还没懂|那|它|再|请|能|多|个|呢|吗|吧|说|讲|举/g, "");
  return !rest;
}

function asksToRemember(text: string) {
  const q = text.trim().replace(/’/g, "'");
  return /^(?:do you (?:still )?remember|what (?:did (?:i|we)|have i) (?:tell|say|mention|talk|share|write)|what (?:is|was) my (?:name|cat|dog|sister|job|shift|schedule)|remind me (?:what|which)|which .+ did i|what's (?:my (?:name|cat|dog|shift)|in my notes))\b/i.test(q)
    || /^(?:那|请问)?(?:你们?)?(?:是否)?(?:还记得|记不记得|想得起)|^你记得|^(?:我)?(?:上次|之前)(?:我)?(?:跟你)?(?:说|提|聊)过?.{0,30}(?:什么|哪|谁|多久|几)/.test(q);
}

// Explicit requests for a stored fact are lookups. An LLM should never complete a
// personal record with a plausible-sounding detail that was not actually supplied.
export function memoryLookup(guest: GuestId, input: TurnInput) {
  const current = input.messages.at(-1)!.content;
  if (!asksToRemember(current) || /why|explain|analyse|analyze|分析|为什么|怎么看|解释|有什么关系|怎么理解|帮我想/i.test(current)) return;
  const older = activeMessages(input.messages).slice(0, -1).flatMap((m, i) => m.role === "user" && !asksToRemember(m.content)
    ? [{ id: String(i), guest, text: m.content, savedAt: i }] : []);
  const previous = recallNotes(older, guest, current);
  // A shorter correction can have fewer matching words than the obsolete detail.
  const revision = older.slice().reverse().find(item => /^(?:correction|actually|i meant|更正|说错了|其实|改成)/i.test(item.text.trim())
    && recallNotes([item], guest, current).length);
  if (revision && revision.savedAt > (previous[0]?.savedAt ?? -1)) previous.unshift(revision);
  // Current corrections outrank stale saved notes. A question about the
  // notebook itself remains scoped to that notebook.
  const notebook = /手记|notebook|my notes/i.test(current);
  const saved = notebook || !previous.length;
  const lines = saved ? input.notes : previous.slice(0, 1).map(n => n.text);
  if (input.language === "en") {
    if (!lines.length) return "I couldn’t find that in our conversation or your selected notes.";
    return (saved ? "From your notes" : "You said") + " — " + lines.map(line => "“" + line + "”").join("\n\n");
  }
  if (!lines.length) return "我没找到这段记录。";
  return (saved ? "手记里写着" : "刚才你说过") + lines.map(line => "「" + line + "」").join("\n\n");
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
