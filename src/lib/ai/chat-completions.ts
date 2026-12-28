import { compactHistory, excerpt, personalReading } from "./grounding";
import { getVercelOidcToken } from "@vercel/oidc";
import { llamaPort } from "./provider";
import { embedded } from "./embedded";
import { z } from "zod";
import { localRequest } from "../local-worker";
import type { Persona } from "../personas";
import type { Retrieved } from "../rag/types";
import { dialogueFrame, turnStyle } from "../prompt";
import { conversationalMove, lens } from "./style";
import { history } from "./history";
import { exampleNumber, isFollowUp } from "./context";
import type { TurnInput } from "./contract";

const delta = z.object({ choices: z.array(z.object({
  delta: z.object({ content: z.string().nullable().optional() }),
  finish_reason: z.string().nullable().optional(),
})) });

export class CompletionUnavailable extends Error {}

const gatewayModel = "alibaba/qwen3.7-flash";
type Engine = "gateway" | "llama.cpp" | "embedded";

async function openStream(engine: Exclude<Engine, "embedded">, messages: { role: string; content: string }[], signal: AbortSignal) {
  const remote = engine === "gateway";
  const headers = new Headers({ "Content-Type": "application/json" });
  if (remote) {
    // Only deployment credentials participate in the project's Gateway budget.
    const token = await getVercelOidcToken().catch(() => null);
    if (!token) throw new CompletionUnavailable("No deployment identity");
    headers.set("Authorization", "Bearer " + token);
  }
  const options = remote ? {
    model: gatewayModel, temperature: 0.5, max_tokens: 384, reasoning_effort: "none",
    providerOptions: { gateway: { zeroDataRetention: true } },
  } : {
    model: process.env.CAFE_MODEL || "local", temperature: 0.32, max_tokens: 450,
    repeat_penalty: 1.06, chat_template_kwargs: { enable_thinking: false },
  };
  const url = remote ? "https://ai-gateway.vercel.sh/v1/chat/completions"
    : `http://127.0.0.1:${llamaPort()}/v1/chat/completions`;
  // A cold 4B GPU reload on the demo laptop can take over 25 seconds.
  // Let it become ready before spending the ordinary generation budget.
  const boot = !remote && process.env.CAFE_SUPERVISED === "1" ? 50000 : 0;
  const init = {
    method: "POST", redirect: "error", cache: "no-store", headers,
    body: JSON.stringify({ ...options, messages, stream: true }),
    signal: AbortSignal.any([signal, AbortSignal.timeout(remote ? 25_000 : 48_000 + boot)]),
  } satisfies RequestInit;
  return (remote ? fetch(url, init) : localRequest(url, init, boot))
    .catch(() => { throw new CompletionUnavailable("Connection failed"); });
}

// The gateway may echo prompts or credentials in error details. Only log
// a local category, never a raw response, prompt, header or user identifier.
async function failure(response: Response) {
  const status = "HTTP " + response.status;
  const body = await response.text().catch(() => "");
  const reasons: [RegExp, string][] = [
    [/payment method|credit card|add a card|billing information/i, "payment method required"],
    [/verif(y|ication)|phone number/i, "verification required"],
    [/restricted.?model|free (tier|credits)|not available.*free/i, "free tier restriction"],
    [/zero.?data|zdr/i, "retention policy"],
    [/insufficient|balance|quota|budget|out of credits/i, "credits or budget"],
    [/oidc|token|credential|authenticat|invalid.key/i, "deployment authentication"],
    [/not enabled|enable.*gateway|opt.in|onboard|activation/i, "gateway activation"],
    [/forbidden|permission|access denied|blocked/i, "access denied"],
    [/parameter|reasoning|invalid.request/i, "unsupported request"],
  ];
  const reason = reasons.find(([test]) => test.test(body))?.[1] ?? "unclassified";
  return new CompletionUnavailable(status + " " + reason);
}

async function* completion(response: Response, signal: AbortSignal) {
  if (!response.ok || !response.body) throw await failure(response);
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  try {
    for (;;) {
      signal.throwIfAborted();
      const { done, value } = await reader.read();
      if (done) throw new CompletionUnavailable("Truncated completion");
      const lines = (buffer + value).split(/\r?\n/);
      buffer = lines.pop()!;
      for (const line of lines) {
        if (!line.startsWith("data:")) continue;
        const data = line.slice(5).trim();
        if (data === "[DONE]") return;
        const choice = delta.parse(JSON.parse(data)).choices[0];
        if (!choice) continue; // Usage-only frames have no choices.
        if (choice.finish_reason && choice.finish_reason !== "stop") throw new CompletionUnavailable("Incomplete answer");
        if (choice.delta.content) yield choice.delta.content;
      }
    }
  } catch (error) {
    signal.throwIfAborted();
    if (error instanceof CompletionUnavailable) throw error;
    throw new CompletionUnavailable("Invalid completion stream");
  } finally {
    await reader.cancel().catch(() => {});
  }
}

async function* smallModel(messages: {role: string; content: string}[], signal: AbortSignal, prefix = "", concise = false) {
  try {
    yield* embedded(messages, AbortSignal.any([signal, AbortSignal.timeout(50_000)]), prefix, concise);
  } catch (error) {
    signal.throwIfAborted();
    const reason = error instanceof Error ? error.message : "";
    const known = /^(busy|context|init|checksum|size|weights|download \d{3})$/.test(reason);
    const code = (error as NodeJS.ErrnoException)?.code;
    throw new CompletionUnavailable(known ? reason : code && /^[A-Z_]+$/.test(code) ? code : "inference failed");
  }
}

export async function composeChat(
  engine: Engine,
  persona: Persona, input: TurnInput, sources: Retrieved[], soft: boolean,
  signal: AbortSignal, onText: (text: string) => void,
) {
  const { speaker, compare, elaborate, revision, task, naming, source, move, correction, concept } = turnStyle(persona, input);
  const example = move === "teach" && isFollowUp(input.messages.at(-1)!.content) ? exampleNumber(input) : 0;
  const card = sources[0]?.meta.license === "original-summary" ? sources[0] : undefined;
  const [idea, ...scenes] = card?.text.split(/\n\s*\n/) ?? [];
  const scene = example && scenes[example - 1];
  const reference = scene ? [] : sources;
  const en = input.language === "en";
  // The shipped 4B desktop demo and the hosted CPU model use the same
  // evidence policy. Other user-selected completion servers stay generative.
  const compact = engine === "embedded" || (engine === "llama.cpp" && process.env.CAFE_SUPERVISED === "1");
  if (compact && !scene) {
    const reading = !soft && card?.question !== input.messages.at(-1)?.content && personalReading(persona, input);
    if (reading) {
      // A compact model often invents an event even when asked only to
      // paraphrase. In this narrow path it ranks two grounded interpretations.
      const [a, b] = reading.options;
      const messages = [
        { role: "system", content: lens(speaker, en) + (en
          ? " Pick the reading closest to the speaker’s dilemma. Answer A or B only."
          : "根据这段经历，选择更贴近对方困惑的一种追问。只输出字母 A 或 B。") },
        { role: "user", content: reading.story + "\nA. " + a + "\nB. " + b },
      ];
      const selection = engine === "embedded" ? smallModel(messages, signal)
        : completion(await openStream("llama.cpp", messages, signal), signal);
      for await (const chunk of selection) {
        if (!chunk.trim()) continue;
        const choice = chunk.trim().toUpperCase();
        if (/^[AB]$/.test(choice)) {
          onText(choice === "A" ? a : b);
          return [];
        }
        break;
      }
      throw new CompletionUnavailable("invalid reading");
    }
  }
  if (engine === "embedded" && !scene) {
    const chat = history(persona, input);
    const current = chat.pop()!;
    if (correction && !soft) {
      // Keep the new fact next to the speaker's original words. With a short
      // context even a single old assistant interpretation tends to resurface.
      const prior = compactHistory(chat).filter(m => m.role === "user").map(m => m.content).join("\n");
      const instruction = en
        ? "Accept your friend's correction. Say what you got wrong and how the new fact changes the situation. Use two short sentences. No advice."
        : "朋友刚刚纠正了你。先说清对方的真实理由，再说这个事实改变了你的哪个判断。用两句口语，不给建议。";
      const update = [
        prior && (en ? "Earlier: " : "之前说：") + prior,
        (en ? "Correction: " : "更正：") + excerpt(current.content, 420),
      ].filter(Boolean).join("\n");
      const messages = [{role: "system", content: instruction}, {role: "user", content: update}];
      for await (const chunk of smallModel(messages, signal, en ? "You" : "原来你", true)) onText(chunk);
      return [];
    }
    const idea = reference.slice(0, compare ? 2 : 1).map(({ section, text }) =>
      section + " — " + text.split("\n")[0].slice(0, 180)).join("\n");
    const method = soft || task ? "" : conversationalMove(speaker, en, move ?? "observe");
    const clarify = !en && !idea && !soft && !task && !chat.length && move === "observe" && current.content.includes("我");
    const question = {
      beauvoir: "从现实条件出发，问一个关于选择的问题。",
      "merleau-ponty": "从身体感受出发，问一个关于动作的问题。",
      zizek: "找出最荒唐的规矩，用幽默的反问让人重新看它。",
      lacan: "找出一个值得追问的词，问问对方为何这样说。",
      husserl: "从对方亲眼见到的细节出发，问一个关于感知的问题。",
      all: "从一个具体细节出发，问一个哲学问题。",
    };
    const instructions = clarify
      ? "你是一个哲学评论者。对方在讲自己的生活，你不在场。不要猜原因。" + question[speaker.id]
      : [
      en ? "Address the user as you. Reply in two short English sentences. No quotes or citations."
        : "和朋友聊天，用第二人称。只用两句中文口语，别引经据典。",
      lens(speaker, en), method,
      idea && (en ? "Apply this idea to their exact situation: " : "把这个观点用在对方的具体处境里：") + idea,
      soft && (en ? "Be gentle. Give no medical or dietary advice." : "语气温和，不提供医疗和饮食建议。"),
    ].filter(Boolean).join("\n");
    const short = [
      {role: "system", content: instructions},
      ...compactHistory(chat),
      {role: "user", content: excerpt(current.content, 560)},
    ];
    const personal = !chat.length && !task && !soft && !concept && move === "observe"
      && (en ? /\b(i|my|me)\b/i : /我/).test(current.content);
    const prefix = personal ? (en ? "You" : "你") : "";
    for await (const chunk of smallModel(short, signal, prefix, !task && !compare && !elaborate)) onText(chunk);
    return [];
  }
  const evidence = reference.map(({ meta, section, text }, i) => {
    const type = meta.license === "original-summary" ? (en ? "Note" : "札记")
      : meta.license === "reading-guide" ? (en ? "Guide" : "导读") : (en ? "Text" : "原著");
    return "[" + (i + 1) + "] " + type + " · " + meta.author + " · " + meta.title + " · " + section + " — " + text.split("\n")[0].slice(0, 420);
  }).join("\n");
  const reconsider = !soft && !source && correction && move === "object";
  // The small model otherwise treats its first interpretation as an established
  // fact. Start from the correction and let the guest pose a better question.
  const system = [
    reconsider ? (en
      ? "Edit a philosophical conversation. Write to the speaker as you. Treat their correction as true. Leave other people's motives open. Only use readings as background. Never invent or attribute quotations."
      : "你是一名哲学编辑。用第二人称回应朋友。接受朋友的澄清。自然、精确，别猜测任何人的动机。材料仅作背景，不编造引文。")
      : dialogueFrame(persona, input, reference, soft),
    reference.length && (en
      ? "Mark the end of each borrowed idea with its exact source number, e.g. [1]. Leave your own observations unmarked."
      : "借用资料的观点时在句末标注对应的序号，例如 [1]。自己的观察不用标注。"),
    evidence,
  ].filter(Boolean).join("\n");
  // A small model tends to copy its own previous example. Ground an explicit request
  // for another example in a fresh scene from the same reading instead.
  const turns = scene
    ? [{ role: "user", content: en ? "Retell the supplied scene in two short, plain English sentences. Keep its people, actions and objects exactly as given. No invented details, commentary or metaphor. The point is: " + idea + "\nUse only this new scene: " + scene : [
      "读者想再听一个例子。请把下面这个情景改写成两句话，开头直接写人物和动作。只讲这一个故事，不加前言。",
      "概念：" + idea, "情景：" + scene, "读者的要求：" + input.messages.at(-1)!.content,
    ].join("\n") }]
    : history(persona, input);
  // Recent history may use a different language. Keep the current reply in the
  // language chosen for this turn, without translating the user's stored words.
  const last = turns.at(-1)!;
  if (!scene) {
    const deep = !input.voice && (compare || elaborate);
    const length = input.voice && !task ? (en ? "Open with a short clause and a pause. Two spoken sentences, at most 32 words" :
      "第一小句用六到十个字说出一个具体观察，接一个自然停顿。最多一个反问，四十个字以内，用两句话") :
      task && !input.voice ? (en ? "Reply" : "") :
      deep ? (en ? "Two short paragraphs" : "用两小段展开") : (en ? "Two sentences" : "用两句话");
    const evidenceRule = reference.length
      ? (en ? "Mark borrowed ideas with [1], [2] etc. only as applicable." : "用到资料才在相应句末标序号。")
      : (en ? "Give your own answer without citations." : "直接说你的想法，省去引文。");
    const focus = soft || source || !move ? "" : conversationalMove(speaker, en, move);
    const direction = revision ? (en
      ? "Address the person as you. Use 'your' for their relationships. Answer with the corrected fact alone, in one sentence. No additional possibilities, dates or speculation."
      : "用第二人称说出对方纠正的事实，据此更新看法，别猜测原因。") : naming
        ? (en ? "Start with the name you choose." : "先给出你起的名字。") : focus;
    let grounding = "";
    if (concept) {
      grounding = en ? "Give one term and explain it in the earlier scene." : "只点出一个概念，回到刚才的细节讲明白。";
      if (card) grounding += en ? " Consider “" + card.section + "” if it fits." : "若贴切可用「" + card.section + "」。";
    } else if (move === "observe") {
      grounding = en ? "Under 35 words. Use one concrete detail. Leave motives open." : "从细节起笔。不知道的事就留白，别替人下结论。";
    }
    const personalQuestion = !task && !soft && !source && !revision && (en
      ? /\b(?:when did you last|when was the last time you|have you ever|your childhood)\b/i
      : /你(?:自己)?(?:上(?:一)?次|最后一次|最近一次|小时候|有没有过|经历过|也曾经)/).test(last.content);
    if (personalQuestion) {
      // Speak to the dilemma in the question, without writing an autobiography.
      last.content = en
        ? "Reflect on this question: “" + last.content + "”. You have no personal memories. Give a position about the issue, grounded in a hypothetical example. Begin with If. " + focus + " Two short sentences. " + evidenceRule
        : "请评论这句反问里隐含的观点：「" + last.content + "」。把提问中的动作放进一个假设，第一句以「如果」开始。你没有私人生活或回忆。只谈这个假设中的人。" + focus + "两句口语，合计四十字。" + evidenceRule;
    } else if (reconsider) {
      const prior = turns.slice(0, -1).map(t => t.content).join("\n");
      const ask = conversationalMove(speaker, en, "reframe");
      last.content = [
        prior && (en ? "Earlier context only: " : "背景：") + prior,
        (en ? "The speaker's correction: " : "朋友刚刚澄清的事实：") + last.content,
        en ? "In one short sentence say what changed. " + direction + " Then ask one precise follow-up. " + ask + " Use at most 35 words of English."
          : "先用一句短话说这条事实改变了什么。再给朋友一个更准确的问题。" + ask + "只写这两句，50字以内。",
        evidenceRule,
      ].filter(Boolean).join("\n");
      turns.splice(0, turns.length - 1);
    } else last.content += en
      ? "\n[" + direction + " " + grounding + " " + (revision ? "Reply" : length) + " in plain English. Address the speaker as you. No preamble, symbolism or Markdown. " + evidenceRule + "]"
      : "\n[" + direction + grounding + length + "口语回应，说话的人是你对面的朋友，用第二人称。紧扣原话，不虚构、抒情或揣测动机。" + evidenceRule + "]";
  }
  const account = !scene && !soft && personalReading(persona, input);
  if (account) {
    const task = en
      ? "Quote one precise detail from the speaker’s account, including the object or location. Offer a new interpretation as a possibility. Do not invent actions or decide motives for the speaker."
      : "回应对方的那段经历。原样引用一个具体细节，保留原有的物件、地点或人物关系。从你的视角提出一个新的可能。不可替人补写动作或断定动机。";
    last.content += "\n[" + task + "]";
  }
  const instruction = scene ? (en ? "Retell the example faithfully in English." : "准确地转述给定的例子。") : system;
  const messages = [{ role: "system", content: instruction }, ...turns];
  const output = engine === "embedded" ? smallModel(messages, signal)
    : completion(await openStream(engine, messages, signal), signal);

  // Hold only a possible unfinished reference, even when the brackets arrive separately.
  const refs = new Set<string>(scene ? ["1"] : []);
  let tail = "";
  let started = false;
  let space = "";
  for await (const chunk of output) {
    const text = (tail + chunk).replace(/\[(\d+)\]/g, (_, n: string) => {
      if (/^[1-9]\d*$/.test(n) && Number(n) <= reference.length) {
        refs.add(n);
      }
      return "";
    });
    tail = text.match(/\[\d*$/)?.[0] ?? "";
    // Keep whitespace pending through a split citation, including "word [1].".
    const ready = (space + text.slice(0, text.length - tail.length))
      .replace(/[ \t]+(?=[.,!?。！？、，；：\n])/g, "");
    space = ready.match(/\s+$/)?.[0] ?? "";
    const visible = ready.slice(0, ready.length - space.length);
    if (visible) {
      onText(started ? visible : visible.trimStart());
      started = true;
    }
  }
  if (!started) throw new CompletionUnavailable("Empty completion");
  if (tail) onText(tail);
  return [...refs];
}
