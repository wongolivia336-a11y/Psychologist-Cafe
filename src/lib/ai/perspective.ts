import type { ChatMessage } from "./contract";
import { guests, type GuestId } from "../guests";

export const changesTopic = (text: string) =>
  /change (?:the )?subject|new topic|start (?:over|fresh)|forget (?:that|our|the)|don[’']t (?:mention|use)|换个话题|不聊这个|说点别的|不提之前|别提|不要回忆|我们重新开始/i.test(text);

// Only deictic questions should borrow an earlier scene for retrieval.
export function asksForConcept(text: string) {
  const q = text.trim().replace(/[.!?。！？]+$/, "").replace(/’/g, "'");
  return /^(?:那|所以)?(?:这|那|这种情况|这件事|这个现象|刚才那件事)(?:个|里|里面)?(?:在哲学上|在哲学里|用哲学的话)?(?:叫什么(?:名字)?|怎么称呼|(?:对应|涉及|属于|有)(?:哪个|什么|哪些)(?:哲学)?概念|能用一个概念解释吗)[呢吗]?$/u.test(q)
    || /^(?:what(?:'s| is) the (?:philosophical )?(?:term|concept|idea|name) (?:for|behind) (?:that|this)|is there a (?:philosophical )?(?:name|term) for (?:that|this)|what do you call (?:that|this)(?: in philosophy)?)$/i.test(q);
}

const names = guests.flatMap(g => [g.short, g.latin, g.latin.split(" ").at(-1)!, g.id])
  .map(name => name.toLowerCase()).sort((a, b) => b.length - a.length);

// A named seat can be a change of perspective on the same story.
export function asksPerspective(text: string) {
  const q = text.toLowerCase().trim().replace(/[.!?。！？]+$/, "");
  if (changesTopic(q)) return false;
  const name = names.find(n => q.includes(n));
  const subject = name ? q.replace(name, /[a-z]/.test(q) ? "you" : "你") : q;
  return /^(?:那|如果是|换成|换作|换|那么)?你[，, ]*(?:呢|怎么看|会怎么看|会怎么说|会怎么想|怎么看这件事|怎么看这事|怎么想|怎么说|的看法呢|觉得呢)$/.test(subject)
    || /^(?:and you|what about you|(?:and |so )?(?:what (?:would|does|do) you (?:think|say|make of (?:it|that|this))(?: (?:about|of|to) (?:this|that|it))?|how would you (?:see|read|interpret) (?:it|that|this)))$/.test(subject)
    || /刚才那件事|还是刚才|换个角度看这|还是这件事|同一件事|the same (?:story|situation|scene)|what i just told you/.test(q);
}

type TableLine = ChatMessage & { view: GuestId; mode?: string };

// Carry one public user turn only on an explicit hand-off. Do not relay private
// notes, other seats' answers, memory commands or a completed sensitive exchange.
export function tableHistory(lines: TableLine[], seat: GuestId, question: string): ChatMessage[] {
  let start = lines.length;
  while (start > 0 && lines[start - 1].view === seat && lines[start - 1].mode !== "crisis") start--;
  const sameSeat: ChatMessage[] = lines.slice(start).map(({ role, content, receipt }) => ({ role, content, receipt }));
  if (!start || changesTopic(question) || !asksPerspective(sameSeat[0]?.content ?? question)) return sameSeat;
  for (let i = start - 1; i >= 0; i--) {
    const { role, mode, content } = lines[i];
    if (mode === "crisis" || mode === "quiet" || mode === "memory" || mode === "gentle") break;
    if (role !== "user") continue;
    if (changesTopic(content) || /手记|记住|记得|remember|notebook|my notes/i.test(content)) break;
    if (asksPerspective(content)) continue;
    sameSeat.unshift({ role, content });
    break;
  }
  return sameSeat;
}
