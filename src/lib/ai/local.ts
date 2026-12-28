import { personalReading } from "./grounding";
import { exampleNumber } from "./context";
import { guests } from "../guests";
import type { Persona } from "../personas";
import type { Retrieved } from "../rag/types";
import type { TurnInput } from "./contract";
import { findBanned } from "../safety";

export function localReply(guest: Persona, input: TurnInput, sources: Retrieved[], soft: boolean) {
  const text = input.messages.at(-1)!.content;
  const response = (text: string, refs: string[] = []) => ({ text, refs });
  const first = sources[0];
  const en = input.language === "en";
  const reading = !soft && !sources.length && personalReading(guest, input);
  if (reading) return response(reading.options[0]);
  if (first?.meta.license === "reading-guide") {
    const { title, author } = first.meta;
    return response([author, title, first.section].join(" · ") + "\n\n" + first.text, ["1"]);
  }
  if (en) {
    if (/^(who are you|what is this|what can you do)/i.test(text)) return response("This is Philosopher’s Café. Bring a question from your day or explore a reading together.");
    if (soft && !sources.length) return response("That sounds exhausting. We can take it one moment at a time.");
    if (input.notes.length && !first && !findBanned(input.notes[0]).length) return response("You wrote “" + input.notes[0] + "” What stands out to you now?");
    if (first?.meta.license === "original-summary") {
      const parts = first.text.split(/\n\s*\n/);
      const other = sources[1];
      if (other?.meta.license === "original-summary" && /compare|contrast|difference|versus/i.test(text)) {
        return response([first, other].map(s => s.meta.author + " · " + s.section + "\n" + s.text.split("\n")[0]).join("\n\n"), ["1","2"]);
      }
      const n = exampleNumber(input);
      return response(n ? parts[n] ?? first.question ?? parts[0] : parts[0], ["1"]);
    }
    if (first?.meta.license === "public-domain") return response("Logical Investigations · " + first.section + "\n\n" + first.text.slice(0,360), ["1"]);
    if (input.memory) return response("What catches your eye first about the object you brought?");
    if (input.dish) return response("What did you notice when you took that photograph?");
    if (/^(?:hi|hello|hey)\b/i.test(text)) return response("Hello. What’s been on your mind today?");
    if (/^thank/i.test(text)) return response("You’re welcome. We can pick this up any time.");
    return response("I couldn’t find a close reading for that. Try a detail from the scene or pick a question from the library.");
  }
  if (/^(你是谁|你能做什么|这是什么地方|介绍一下自己|你是AI吗)[呀啊吗！!？?。\s]*$/i.test(text)) {
    return response(`这里是在场，一间哲学咖啡馆。你可以和我聊日常，也可以一起读${guest.id === "all" ? guests.map(g => g.short).join("、") : guest.short}的作品。`);
  }
  if (soft && !sources.length) return response("这听起来很累。你愿意的话，可以从今天最费力的那件事说起。");
  if (input.notes.length && (!sources.length || /还记得|手记|上次/.test(text)) && !findBanned(input.notes[0]).length) {
    const line = input.notes[0].slice(0, 60).replace(/[。！？，；\s]+$/, "");
    return response(`手记里有一句「${line}」。今天重读它，哪一个词听起来和当时不同？`);
  }
  if (input.memory && (!sources.length || /桌上|物件|这件/.test(text))) {
    return response(`${input.memory.object}放在这里，桌面就有了一个中心。先看见它的是哪一面？`);
  }
  if (input.dish?.colors.length && /照片|颜色|桌上|这张/.test(text)) {
    return response(`照片里那抹${input.dish.colors[0]}，在眼前的光线下也一样吗？`);
  }
  const card = sources[0];
  if (card?.meta.license === "original-summary") {
    const [lead, ...examples] = card.text.split(/\n\s*\n/);
    const other = sources[1];
    if (other?.meta.license === "original-summary" && /比较|区别|不同|相比|分别|对比|异同/.test(text)) {
      return response(`${card.meta.author} · ${card.section}\n${lead}\n\n${other.meta.author} · ${other.section}\n${other.text.split("\n")[0]}`, ["1", "2"]);
    }
    const replies = new Set(input.messages.filter(m => m.role === "assistant").map(m => m.content));
    if (input.messages.at(-2)?.content === lead || /举个例|举例|例子|举一例/.test(text)) {
      const example = examples.find(e => !replies.has(e));
      if (example) return response(example, ["1"]);
      if (other?.meta.license === "original-summary") return response(other.text.split(/\n\s*\n/)[0], ["2"]);
      return response(`这条札记提到的另一个问题是「${card.question}」`, ["1"]);
    }
    return response(lead, ["1"]);
  }
  if (card?.meta.license === "public-domain") {
    return response(`《逻辑研究》${card.section} 中有一段相关原文。\n\n${card.text.slice(0, 360)}${card.text.length > 360 ? "…" : ""}`, ["1"]);
  }
  if (/^(你好|嗨|在吗|hi|hello|早上好|晚上好)[呀啊吗！!？?。\s]*$/i.test(text)) {
    return response("你好。最近有什么事，让你多想了一会儿？");
  }
  if (/^(谢谢|多谢|感谢|好的|明白了|懂了)/.test(text)) return response("不客气，随时可以接着聊。");
  const scope = guest.id === "all" ? "知识库" : guest.short + "的条目";
  return response(`${scope}里还没有匹配的内容。换个关键词，或点「随机一问」看看别的问题。`);
}
