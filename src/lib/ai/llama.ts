import { llamaPort } from "./provider";
import { z } from "zod";
import type { Persona } from "../personas";
import type { Retrieved } from "../rag/types";
import { dialogueFrame, turnStyle } from "../prompt";
import { conversationalMove } from "./style";
import { history } from "./history";
import { exampleNumber, isFollowUp } from "./context";
import type { TurnInput } from "./contract";

const delta = z.object({ choices: z.array(z.object({
  delta: z.object({ content: z.string().nullable().optional() }),
  finish_reason: z.string().nullable().optional(),
})).min(1) });

export class LlamaUnavailable extends Error {}

async function* completion(response: Response, signal: AbortSignal) {
  if (!response.ok || !response.body) throw new LlamaUnavailable("llama.cpp HTTP " + response.status);
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  try {
    for (;;) {
      signal.throwIfAborted();
      const { done, value } = await reader.read();
      if (done) throw new LlamaUnavailable("Truncated completion");
      const lines = (buffer + value).split(/\r?\n/);
      buffer = lines.pop()!;
      for (const line of lines) {
        if (!line.startsWith("data:")) continue;
        const data = line.slice(5).trim();
        if (data === "[DONE]") return;
        const choice = delta.parse(JSON.parse(data)).choices[0];
        if (choice.finish_reason === "length") throw new LlamaUnavailable("Truncated answer");
        if (choice.delta.content) yield choice.delta.content;
      }
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
}

export async function composeLocal(
  persona: Persona, input: TurnInput, sources: Retrieved[], soft: boolean,
  signal: AbortSignal, onText: (text: string) => void,
) {
  const example = isFollowUp(input.messages.at(-1)!.content) ? exampleNumber(input) : 0;
  const card = sources[0]?.meta.license === "original-summary" ? sources[0] : undefined;
  const [idea, ...scenes] = card?.text.split(/\n\s*\n/) ?? [];
  const scene = example && scenes[example - 1];
  const reference = scene ? [] : sources;
  const en = input.language === "en";
  const evidence = reference.map(({ meta, section, text }, i) => {
    const type = meta.license === "original-summary" ? (en ? "Note" : "札记")
      : meta.license === "reading-guide" ? (en ? "Guide" : "导读") : (en ? "Text" : "原著");
    return "[" + (i + 1) + "] " + type + " · " + meta.author + " · " + meta.title + " · " + section + " — " + text.split("\n")[0].slice(0, 420);
  }).join("\n");
  const system = [
    dialogueFrame(persona, input, reference, soft),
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
    const { speaker, compare, elaborate, revision, task, naming, source } = turnStyle(persona, input);
    const deep = !input.voice && (compare || elaborate);
    const length = task && !input.voice ? (en ? "Reply" : "") :
      deep ? (en ? "Two short paragraphs" : "用两小段展开") : (en ? "Two sentences" : "用两句话");
    const evidenceRule = reference.length
      ? (en ? "Mark borrowed ideas with [1], [2] etc. only as applicable." : "用到资料才在相应句末标序号。")
      : (en ? "Give your own answer without citations." : "直接说你的想法，省去引文。");
    const focus = deep || soft || source || task ? "" : conversationalMove(speaker, en);
    const direction = revision ? (en
      ? "Address the person as you. Use 'your' for their relationships. Answer with the corrected fact alone, in one sentence. No additional possibilities, dates or speculation."
      : "用第二人称说出对方纠正的事实，据此更新看法，别猜测原因。") : naming
        ? (en ? "Start with the name you choose." : "先给出你起的名字。") : focus;
    last.content += en
      ? "\n[" + direction + " " + (revision ? "Reply" : length) + " in plain English. Address the speaker as you. No preamble, symbolism or Markdown. " + evidenceRule + "]"
      : "\n[" + direction + length + "口语回应，说话的人是你对面的朋友，用第二人称。紧扣原话，不虚构、抒情或揣测动机。" + evidenceRule + "]";
  }
  const response = await fetch(`http://127.0.0.1:${llamaPort()}/v1/chat/completions`, {
    method: "POST", redirect: "error", cache: "no-store", headers: { "content-type": "application/json" },
    body: JSON.stringify({
      model: process.env.CAFE_MODEL || "local", messages: [{ role: "system", content: scene ? (en ? "Retell the example faithfully in English." : "准确地转述给定的例子。") : system }, ...turns],
      stream: true, temperature: 0.32, repeat_penalty: 1.06, max_tokens: 450, chat_template_kwargs: { enable_thinking: false },
    }),
    signal: AbortSignal.any([signal, AbortSignal.timeout(48_000)]),
  }).catch(() => { throw new LlamaUnavailable("llama.cpp unavailable"); });

  // Hold only a possible unfinished reference, even when the brackets arrive separately.
  const refs = new Set<string>(scene ? ["1"] : []);
  let tail = "";
  let started = false;
  let space = "";
  for await (const chunk of completion(response, signal)) {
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
  if (tail) onText(tail);
  return [...refs];
}
