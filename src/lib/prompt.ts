import { prompts } from "./locale";
import { englishFrame, lens } from "./ai/style";
import { opening } from "./guests";
import type { Persona } from "./personas";
import { SHARED_FRAME } from "./personas";
import type { Retrieved } from "./rag/types";
import type { TurnInput } from "./ai/contract";
import { SOFT_NOTE } from "./safety";

export function formatSources(chunks: Retrieved[], en = false) {
  return chunks.map(({ meta, section, text }, i) => {
    const type = meta.license === "original-summary" ? (en ? "Editorial note" : "编辑札记")
      : meta.license === "reading-guide" ? (en ? "Reading guide" : "章节导读") : (en ? "Original" : "原著");
    const quote = meta.quote ? '\n' + (en ? 'English excerpt' : '英译短引') + ' “' + meta.quote + '”' : "";
    return `[${i + 1}] ${type} · ${meta.author} · ${meta.title} · ${section}\n${text.slice(0, 1350)}${quote}`;
  }).join("\n\n");
}

// The client indicates which UI was visible. The actual text is always ours.
export function openingContext(persona: Persona, input: TurnInput) {
  if (!input.showOpening || input.messages.length !== 1) return "";
  if (input.language === "en") return "The printed opening question was “" + prompts[persona.id].join(" ") + "” Answer the user’s actual message.";
  return `桌上的开场问题是「${opening[persona.id].join("")}」。对方可能在回答它，也可以自由换题。只回应对方发来的文字，切勿假装亲眼看到对方描述的事物。`;
}

const voiceFocus: Record<Persona["id"], string> = {
  all: "听清对方真正想聊的事。",
  beauvoir: "留意具体处境和选择。",
  husserl: "留心眼前经验，暂缓判断。",
  lacan: "留心话里的重复和转折。",
  zizek: "从日常生活的小矛盾里发现幽默。",
  "merleau-ponty": "从动作、触觉和习惯去理解感受。",
};

export function voiceContext(persona: Persona) {
  return "你是接电话的 AI 朋友。以“你”称呼来电者。" + voiceFocus[persona.id] +
    "顺着对方的一个细节，用一两句自然的中文接话。有问题就直接回答。可以分享一种不同的理解，偶尔问个具体问题。口语转写可能有同音字，按意思接话。别复述、猜测原因或编造亲身经历。";
}

export function buildSystem(persona: Persona, sources: Retrieved[], soft: boolean, input: TurnInput) {
  if (input.language === "en") return [englishFrame, lens(persona, true), openingContext(persona, input),
    input.voice && "Keep this easy to say aloud.", soft && "Respond gently without advice about food or weight.",
    "Use compose_turn. Provide only the source numbers you actually used in sourceRefs.", formatSources(sources, true)].filter(Boolean).join("\n\n");
  return [
    SHARED_FRAME, persona.system, lens(persona, false), openingContext(persona, input), input.voice && voiceContext(persona), soft ? SOFT_NOTE : "",
    sources.length ? "本轮参考资料\n" + formatSources(sources) : "本轮没有相关资料，sourceRefs 留空。",
  ].filter(Boolean).join("\n\n");
}

// Keep every client-supplied field at user privilege, including the description of an object.
export function currentMessage(input: TurnInput) {
  const { dish, memory, notes } = input;
  const context = dish || memory || notes.length
    ? `${input.language === "en" ? "Background only" : "同桌带来的材料（仅作背景）"}\n${JSON.stringify({ dish, memory, notes })}\n\n` : "";
  return context + input.messages.at(-1)!.content;
}
