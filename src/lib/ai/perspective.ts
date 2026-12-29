import { mentionedAuthors } from "../library";
import { asksForSource, isCorrection, refersToFacts, detailQuestion } from "./intent";
import type { ChatMessage } from "./contract";
import { guests, type GuestId } from "../guests";

export const changesTopic = (text: string) =>
  /change (?:the )?subject|new topic|start (?:over|fresh)|forget (?:that|our|the)|don[’']t (?:mention|use)|换(?:个|一个)?话题|不聊这个|说点别的|不提之前|别提|不要回忆|我们重新开始/i.test(text);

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
  if (/^(?:换你|依你看|在你看来|从你的(?:角度|立场|视角)|换个角度)[，, ]*(?:呢|你?怎么看|你?怎么想|你?会怎么(?:看|说|想|理解)(?:这件事|这事)?|这件事呢)?$/.test(q)
    || /^(?:那|所以)?你(?:会)?(?:怎么理解|如何看待)(?:刚才)?这件事呢?$/.test(q)
    || /^(?:what(?:'s| is) your (?:take|view|reading)(?: (?:of|on) (?:this|it|that))?|from your perspective)$/i.test(q)) return true;
  const name = names.find(n => q.includes(n));
  const subject = name ? q.replace(name, /[a-z]/.test(q) ? "you" : "你") : q;
  return /^(?:那|如果是|换成|换作|换|那么)?你[，, ]*(?:呢|怎么看|会怎么看|会怎么说|会怎么想|怎么看这件事|怎么看这事|怎么想|怎么说|的看法呢|觉得呢)(?:呢|呀|啊)?$/.test(subject)
    || /^(?:and you|what about you|(?:and |so )?(?:what (?:would|does|do) you (?:think|say|make of (?:it|that|this))(?: (?:about|of|to) (?:this|that|it))?|how would you (?:see|read|interpret) (?:it|that|this)))$/.test(subject)
    || /刚才那件事|还是刚才|换个角度看这|还是这件事|同一件事|the same (?:story|situation|scene)|what i just told you/.test(q);
}

type TableLine = ChatMessage & { view: GuestId; mode?: string };

export function isFollowUp(text: string) {
  const prompt = text.toLowerCase().trim().replace(/[.?!。！？]+$/, "");
  if (asksForSource(text) || asksPerspective(text) || asksForConcept(text)) return true;
  if (/^(?:(?:能不能|可以)?(?:换个问法|换个角度|重新提问)[吗呢吧]?|(?:(?:can|could) (?:we|you) )?(?:reframe (?:it|this|that)|ask (?:it|this|that) differently))$/i.test(prompt)) return true;
  if (/^[a-z]/.test(prompt)) return /^(?:(?:could you|can you|please) )?(?:another(?: one)?|give (?:me |us )?(?:an?|another|one more) example|(?:one more|another|an) example|why|how so|go on|tell me more|say more|explain(?: that)?|what do you mean|in (?:plain|simple) (?:english|words))(?:$|\s+(?:for that|is that|that|this|you|can|in|please|from|he|she|it|i|about that)\b)/i.test(prompt);
  if (mentionedAuthors(text).length || /关于|比方说|换个话题|我想聊/.test(text)) return false;
  if (/^(?:再|更|说得|讲得|能否|可否|能不能|可以)*(?:具体|详细|简单|清楚|直白|明白)(?:一?[点些]|点儿)?(?:吗|呢|吧)?$/.test(prompt)) return true;
  if (/^(?:说得有点抽象|还是没懂|太抽象了?|再举|换个例子|换种说法|还有别的例子|再说具体点|换个场景)/.test(text)) return true;
  const rest = text.replace(/[\s，,？！？!。?]/g, "")
    .replace(/能不能|可不可以|怎么理解|什么意思|为什么|没听懂|不同的|说法|这个|这种|然后|还有|后来|刚才|可以|能否|具体|接着|继续|详细|一点|一个|比如|解释|展开|例子|举例|什么|怎么|换个|别的|另一种|日常|场景|人话|通俗|简单|还没懂|那|它|再|请|能|多|个|呢|吗|吧|说|讲|举/g, "");
  return !rest;
}


// Preserve a speaker's additions across a hand-off. A time marker alone
// is weak evidence, so also look for a pronoun, an explicit continuation
// or a shared subject. Independent questions start a new scene.
function continues(scene: ChatMessage[], text: string) {
  if (/^(?:补充|再补|还有个细节|还有一点|后来|结果|其实|可是|不过|但|而且|刚刚|当时|另外一点|说回|那天|那时|对了|刚才|then\b|but\b|in fact\b|it turns out|one more thing|as it happens)/i.test(text)) return true;
  if (/^(?:他|她|它|这件|那件|这次|那次|he |she |it |they |that |those )/i.test(text)) return true;
  const prior = scene.slice(-3).map(m => m.content.toLowerCase()).join("\n");
  for (const m of text.toLowerCase().matchAll(/(?=([\p{Script=Han}]{2}))|[a-z]{4,}/gu)) {
    const term = m[1] || m[0];
    if (!/^[我你他的了在是不也又和有都还让把给会想]|[的了是吗呢]|^(?:this|that|with|what|have|from|just|when|your|about|think|would)$/.test(term) && prior.includes(term)) return true;
  }
  return false;
}

// Preserve the original dilemma. A request to defend, retract or cite a
// previous answer belongs to that exchange. Keep quoted speech intact.
function asksPreviousSpeaker(sentence: string) {
  if (/[「」“”"]/.test(sentence)) return false;
  if (asksForSource(sentence)) return true;
  const q = sentence.replace(/^(?:这样说来|这么说|那(?:么)?|所以|现在|这下)[，, ]*/, "");
  if (/^(?:请|试着)?(?:反驳你自己|只(?:说|复述)我(?:实际|刚才))/.test(q)) return true;
  if (/^(?:这|那|这样|这件事|这点|这会儿)(?:会|能|是否|会不会|能不能)?(?:改变|影响|推翻|动摇)你(?:刚才|原来|最初)?的(?:判断|理解|观点|解释|回答|看法|结论)[呢吗么？?。]*$/.test(q)) return true;
  if (/^你/.test(q) && /[?？吗呢么]$/.test(q)) {
    const judgment = /^你(?:刚才|之前|方才|原来|刚刚)?的?(?:那个)?(?:判断|说法|推论|理解|结论|想法|回答|看法|解释|观点|论点)/;
    return judgment.test(q) || /^你.{0,8}(?:改口|改判|收回|修正|改变看法|还这么想|还这么说|还认为|还会这么|刚才说的)/.test(q);
  }
  const english = q.replace(/^(?:so|then|now|given that)[, ]+/i, "");
  return /^(?:does (?:that|this)|would (?:that|this)) (?:change|alter) your\b/i.test(english)
    || /^(?:do|would|will|can|could) you (?:still (?:think|say|stand by)|(?:revise|change|retract|defend) your)\b/i.test(english)
    || /^(?:what about your (?:earlier|previous)|(?:please )?(?:reconsider|retract|defend|challenge) your)\b/i.test(english);
}

export function sharedAccount(text: string): string {
  const sentences = text.trim().split(/(?<=[。！？!?；;\n])|(?<=\.)(?=\s+[A-Z])/iu);
  while (sentences.length && asksPreviousSpeaker(sentences.at(-1)!.trim())) sentences.pop();
  return sentences.join("").trim();
}

// A visitor may ask about a concrete detail immediately after changing seats.
// General prompts to search memory or the notebook stay scoped to this seat.
function tableDetail(text: string) {
  return text.length < 80 && detailQuestion(text)
    && !/手记|笔记|notebook|my notes|换个话题/i.test(text)
    && /那[张本把件个条只封杯枚辆家次天]|刚才|刚刚|我(?:说过|提过|说的|提到)|它|^颜色呢|^位置呢|\b(?:that|it|earlier|i told you|i mentioned)\b/i.test(text);
}

// tableHistory sends prior speakers' *user turns* first. An assistant turn
// before the perspective request means this was already the active seat.
export function handoffIndex(messages: ChatMessage[]): number {
  const i = messages.findIndex(m => m.role === "assistant" || asksPerspective(m.content) || tableDetail(m.content));
  return i > 0 && messages[i].role === "user" ? i : -1;
}

export function sceneTurns<T extends ChatMessage>(messages: T[]): T[] {
  let scene: T[] = [];
  for (const line of messages) {
    if (line.role !== "user") continue;
    const text = line.content;
    if (changesTopic(text)) {
      scene = [];
      if (!/[，,。.!！?？]\s*\S/.test(text)) continue;
    }
    if (scene.length && isCorrection(text)) { scene.push(line); continue; }
    if (scene.length && !sharedAccount(text)) continue;
    if (isFollowUp(text) || refersToFacts(text) || (scene.length && detailQuestion(text) && text.length < 25)) continue;
    if (scene.length && continues(scene, text)) scene.push(line);
    else scene = [line];
  }
  return scene;
}

// Reserve room for the original account and newest change before trimming
// recent chatter. Keep the original order and the signed assistant messages.
export function boundedHistory<T extends ChatMessage>(lines: T[], limit = 30): T[] {
  if (lines.length <= limit) return lines;
  if (limit < 1) return [];
  const scene = sceneTurns(lines);
  const amendment = scene.slice().reverse().find(m => isCorrection(m.content));
  const pins = new Set([scene.at(-1), scene[0], amendment].filter(Boolean).slice(0, limit));
  if (pins.size === limit) return lines.filter(m => pins.has(m));
  const tail = lines.filter(m => !pins.has(m)).slice(-(limit - pins.size));
  const keep = new Set([...pins, ...tail]);
  return lines.filter(m => keep.has(m));
}

export function tableHistory(lines: TableLine[], seat: GuestId, question: string): ChatMessage[] {
  if (changesTopic(question)) return [];
  let start = lines.length;
  while (start > 0 && lines[start - 1].view === seat && lines[start - 1].mode !== "crisis") {
    start--;
    if (lines[start].role === "user" && changesTopic(lines[start].content)) break;
  }
  const same: ChatMessage[] = lines.slice(start).map(({ role, content, receipt }) => ({ role, content, receipt }));
  const opening = same[0]?.content ?? question;
  if (!start || !(asksPerspective(opening) || tableDetail(opening))) return same;

  // Cross seats on a hand-off or a reference to a specific detail. A new discussion
  // on an intervening seat supersedes any earlier one.
  const lookups = new Set<TableLine>();
  let begin = start;
  while (begin > 0) {
    const { role, content, mode } = lines[begin - 1];
    if (mode === "crisis" || mode === "quiet" || mode === "gentle") break;
    if (mode === "memory") {
      // A successful detail lookup may use a short question without a
      // "remember" prefix. Skip that exchange, including the local answer.
      // Keep explicit corrections, never bridge a private note or a reset.
      const request = lines[begin - 2];
      if (!request || request.role !== "user" || request.view !== lines[begin - 1].view ||
        changesTopic(request.content) || /手记|记住|notebook|my notes/i.test(request.content)) break;
      if (!isCorrection(request.content)) {
        if (!refersToFacts(request.content) && !detailQuestion(request.content)) break;
        lookups.add(request);
        begin -= 2;
        continue;
      }
    }
    if (role === "user" && /手记|记住|记得|remember|notebook|my notes/i.test(content)) break;
    begin--;
    if (role === "user" && changesTopic(content)) break;
  }
  const scene = sceneTurns(lines.slice(begin, start).filter(m => !lookups.has(m)));
  return [...scene.map(({role, content}) => ({role, content})), ...same];
}
