import { mentionedAuthors } from "../library";
import { recallNotes } from "../notes";
import type { GuestId } from "../guests";
import type { ChatMessage, TurnInput } from "./contract";

export function isFollowUp(text: string) {
  if (mentionedAuthors(text).length || /关于|比方说|换个话题|我想聊/.test(text)) return false;
  if (/^(?:说得有点抽象|还是没懂|太抽象了?|再举|换个例子|换种说法|还有别的例子|再说具体点|换个场景)/.test(text)) return true;
  const rest = text.replace(/[\s，,？！？!。?]/g, "")
    .replace(/能不能|可不可以|怎么理解|什么意思|为什么|没听懂|不同的|说法|这个|这种|然后|还有|后来|刚才|可以|能否|具体|接着|继续|详细|一点|一个|比如|解释|展开|例子|举例|什么|怎么|换个|别的|另一种|日常|场景|人话|通俗|简单|还没懂|那|它|再|请|能|多|个|呢|吗|吧|说|讲|举/g, "");
  return !rest;
}

const asksToRemember = (text: string) => /^(?:那|请问)?(?:你们?)?(?:是否)?(?:还记得|记不记得|想得起)|^你记得|^(?:我)?(?:上次|之前)(?:我)?(?:跟你)?(?:说|提|聊)过?.{0,30}(?:什么|哪|谁|多久|几)/.test(text.trim());

// Explicit requests for a stored fact are lookups. An LLM should never complete a
// personal record with a plausible-sounding detail that was not actually supplied.
export function memoryLookup(guest: GuestId, input: TurnInput) {
  const current = input.messages.at(-1)!.content;
  if (!asksToRemember(current) || /分析|为什么|怎么看|解释|有什么关系|怎么理解|帮我想/.test(current)) return;
  const older = activeMessages(input.messages).slice(0, -1).flatMap((m, i) => m.role === "user" && !asksToRemember(m.content)
    ? [{ id: String(i), guest, text: m.content, savedAt: i }] : []);
  const previous = recallNotes(older, guest, current);
  const lines = input.notes.length ? input.notes : previous.map(n => n.text);
  if (!lines.length) return "我没找到这段记录。";
  const from = input.notes.length ? "手记里写着" : "刚才你说过";
  return from + lines.map(line => "「" + line + "」").join("\n\n");
}

// A new subject starts a new model context, without deleting the visible conversation.
export function activeMessages(messages: ChatMessage[]) {
  let start = 0;
  for (let i = 0; i < messages.length; i++) {
    const { role, content } = messages[i];
    if (role !== "user") continue;
    if (/换个话题|不聊这个|说点别的|不提之前|别提|不要回忆|我们重新开始/.test(content)) start = i;
    if (mentionedAuthors(content).length && !/我刚|刚才|之前|结合|如果是|怎么看这|上面|这件事|这个问题|这句话|我的情况|按他|换成/.test(content)) {
      start = i;
    }
  }
  return messages.slice(start);
}

export function exampleNumber(input: TurnInput) {
  if (!/举例|例子|举一例|再举|换个场景/.test(input.messages.at(-1)!.content)) return 0;
  let n = 0;
  for (const message of input.messages.slice().reverse()) {
    if (message.role !== "user") continue;
    if (!isFollowUp(message.content)) break;
    if (/举例|例子|举一例|再举|换个场景/.test(message.content)) n++;
  }
  return n;
}
