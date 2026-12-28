import type { Guest } from "../guests";
import { turnStyle } from "../prompt";
import { activeMessages } from "./context";
import type { ChatMessage, TurnInput } from "./contract";
import { statements } from "./facts";
import { asksPerspective, sceneTurns } from "./perspective";

// Preserve the beginning (often the subject) and the end (usually the question).
export function excerpt(text: string, max: number) {
  const chars = [...text];
  if (chars.length <= max) return text;
  const head = Math.floor(max * .55);
  return chars.slice(0, head).join("") + "…" + chars.slice(head + 1 - max).join("");
}

export function compactHistory(chat: ChatMessage[]) {
  const account = sceneTurns(chat);
  if (!account.length) return [];
  const first = account[0];
  const latest = account.at(-1)!;
  const last = chat.at(-1);
  const selected = [first];
  if (first !== latest) selected.push(latest);
  if (last && !selected.includes(last)) selected.push(last);
  return selected.map(m => ({role: m.role, content: excerpt(m.content, m.role === "assistant" ? 96 : 220)}));
}

// In a personal reading, the small model compares readings of the same words.
// Only the speaker supplies events. Ordinary dialogue stays generative.
export function personalReading(guest: Guest, input: TurnInput) {
  const { speaker, question, move, task, compare, source } = turnStyle(guest, input);
  const switchSeat = asksPerspective(question);
  if (task || source || compare || (!switchSeat && move !== "observe")) return;
  const active = activeMessages(input.messages);
  const scene = sceneTurns(switchSeat ? active.slice(0, -1) : active);
  const original = scene[0]?.content;
  if (!original || (!switchSeat && (scene[0] !== active.at(-1) ||
    !/(?:我|我们|\b(?:my|i|we)\b)/i.test(original) || !/[。.!！]\s*\S|我把|一直|总是|习惯|舍不得|放不下|keep(?:ing)? |still |every /i.test(original)))) return;
  const fact = statements(original);
  if (!fact && (!switchSeat || !/(?:我|\b(?:my|i|we)\b)/i.test(original))) return;
  const amendments = scene.slice(1).map(m => statements(m.content)).filter(Boolean);
  const latest = amendments.at(-1) ?? fact;
  const fragments = (latest || original).split(/[，,。！？!?；;\n]/).map(t => t.trim()).filter(Boolean);
  const detail = fragments.filter(f => !/^(?:我没|我并没|你误会|不对|I didn't|I did not)/i.test(f))
    .sort((a, b) => b.length - a.length)[0] ?? fragments.at(-1);
  if (!detail || detail.length < 3) return;
  const en = input.language === "en";
  const quote = excerpt(detail, en ? 100 : 40).replace(/[。.]$/, "");
  const story = [excerpt(original, 240), ...amendments.slice(-2).map(t => excerpt(t, 90))].join("\n");
  const time = !amendments.length && fact.match(/(?:[一二两三四五六七八九十百\d]+个?(?:小时|星期|月|周|年|天))/)?.[0];
  const word = original.match(/舍不得|放不下|忍不住|忘不了|不敢|不愿意|应该|必须|总是|习惯|还是|依然|竟然|明明|偏偏|一定要|不得不|终于|一直|只能/)?.[0];
  const keeping = /舍不得.{0,3}(?:扔|丢)|留着|扔掉|收着|保存|保留|throw.+away|held on/i.test(original);
  const anchor = en ? "“" + quote + "”" : "「" + quote + "」";
  const location = quote.match(/(?:夹|放|藏|收|留|存|搁|塞|锁|放置|保管)在([^，。]{2,12}(?:里|内|上|下|中))$/)?.[1];
  const angles = {
    beauvoir: [
      [anchor + "。我听见了两个时刻，做这件事的那天，还有今天重新问起它的你。" +
        (keeping ? "如果不必向当年的自己交代，今天你还愿意留着它吗？" : "今天你还有哪些当时没有的选择？"),
       anchor + " There are two moments here. What would you choose today if you owed no explanation to your earlier self?"],
      ["你说" + anchor + "。" + (time ? "过了" + time + "，当初的选择还需要今天的你点头吗？" + (keeping ? "你有权为了一个全新的理由留下它。" : "") : "如果周围的人都没有意见，你还会做同样的选择吗？"),
       "You said " + anchor + ". Whose expectations would have to change for you to choose differently?"],
    ],
    lacan: [
      ["我会把" + anchor + "和" + (word ? "「" + word + "」" : "你刚才的问法") + "放在一起听。" +
        (word === "舍不得" && keeping ? "把「舍不得」换成「我愿意留着」，你还觉得需要向谁解释吗？" : "如果这句话只能说给一个人听，你希望谁听见？"),
       "Listen to the way you put it. " + anchor + " If only one person could hear you say that, who would it be?"],
      [location && word
        ? "你说的是「" + word + "」。可你还告诉我它在" + location + "。如果把它换个地方，那句「" + word + "」听起来还一样吗？"
        : "你说" + anchor + "。" + (word ? "试着把「" + word + "」从你的话里拿掉。谁会最先听出差别？" : "你等的是一个答案，还是某个人亲口说出这个答案？"),
       "Say " + anchor + " aloud. Are you waiting for an answer, or for a particular person to give it?"],
    ],
    husserl: [
      ["先停在" + anchor + "。把原因搁一下，最先浮现的是一个画面、一种触感，还是一句话？",
       "Stay with " + anchor + ". What comes first, an image, a sensation or a phrase?"],
      [anchor + "。回到那个瞬间，什么是你直接看见的，什么是后来才想到的？",
       "Take " + anchor + ". What did you notice then, and what came to you later?"],
    ],
    "merleau-ponty": [
      ["把" + anchor + "这一刻慢放一下。还没来得及想的时候，你的手已经要往哪儿去了？",
       "Slow down this moment. " + anchor + " Before you could think, where were your hands already going?"],
      ["读到" + anchor + "，我想请你试试只做那个动作，不讲它的故事。身体在哪一步迟疑了，或者根本没有迟疑？",
       "Take " + anchor + ". Imagine making the gesture without telling the story. Is there a moment of hesitation?"],
    ],
    zizek: [
      [anchor + "。我倒想问，谁规定了连这件小事都得有一个说得过去的理由？",
       "You said " + anchor + ". Who made up the rule that even this needs a respectable explanation?"],
      ["听听这句话，" + anchor + "。假如明天人人都被要求这么做，你还会觉得它有同样的意义吗？",
       "Consider " + anchor + ". If everyone were required to do this tomorrow, would it still mean the same thing?"],
    ],
    all: [
      [anchor + "。这件事里，你最想让我们多听一遍的是哪一句？", anchor + " Which part would you like us to hear again?"],
      [anchor + "。换一个在场的人来讲，哪里会有不同？", anchor + " How would the account change if someone else told it?"],
    ],
  }[speaker.id];
  return { story, options: angles.map(a => a[en ? 1 : 0]) };
}
