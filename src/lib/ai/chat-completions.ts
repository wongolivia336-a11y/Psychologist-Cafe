import { deepSeekModel, deepSeekUsage, maxOutput, type DeepSeekMeter } from "./deepseek";
import { compactHistory, excerpt, speakerRecord } from "./grounding";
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
import { asksPerspective, isFollowUp } from "./perspective";
import type { TurnInput } from "./contract";

const delta = z.object({ choices: z.array(z.object({
  delta: z.object({ content: z.string().nullable().optional() }),
  finish_reason: z.string().nullable().optional(),
})) });

export class CompletionUnavailable extends Error {}

const gatewayModel = "alibaba/qwen3.7-flash";
type Engine = "deepseek" | "gateway" | "llama.cpp" | "embedded";

async function openStream(engine: Exclude<Engine, "embedded">, messages: { role: string; content: string }[], signal: AbortSignal, meter?: DeepSeekMeter) {
  const remote = engine === "gateway";
  const headers = new Headers({ "Content-Type": "application/json" });
  if (engine === "deepseek") {
    const key = process.env.DEEPSEEK_API_KEY?.trim();
    if (!key) throw new CompletionUnavailable("DeepSeek is not configured");
    const model = deepSeekModel();
    const body = JSON.stringify({ model, messages, stream: true, stream_options: {include_usage:true},
      max_tokens: maxOutput, thinking: {type:"disabled"} });
    meter?.reserve(model, Buffer.byteLength(body), maxOutput);
    headers.set("Authorization", "Bearer " + key);
    return fetch("https://api.deepseek.com/chat/completions", {
      method:"POST", redirect:"error", cache:"no-store", headers, body,
      signal:AbortSignal.any([signal, AbortSignal.timeout(35_000)]),
    }).catch(() => { throw new CompletionUnavailable("Connection failed"); });
  }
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

async function* completion(response: Response, signal: AbortSignal, meter?: DeepSeekMeter) {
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
        const frame = JSON.parse(data);
        if (meter && frame.usage) {
          meter.settle(deepSeekModel(), deepSeekUsage.parse(frame.usage), String(frame.model || ""));
        }
        const choice = delta.parse(frame).choices[0];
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
  signal: AbortSignal, onText: (text: string) => void, meter?: DeepSeekMeter,
) {
  const { speaker, compare, elaborate, task, move, correction, question } = turnStyle(persona, input);
  const en = input.language === "en";
  const compact = engine === "embedded";
  const handoff = input.messages.length > 1 && asksPerspective(question);
  const reference = sources.slice(0, compact ? (compare ? 2 : 1) : 4);
  const evidence = reference.map(({ meta, section, text }, i) => {
    const type = meta.license === "original-summary" ? (en ? "Note" : "札记")
      : meta.license === "reading-guide" ? (en ? "Guide" : "导读") : (en ? "Text" : "原著");
    return "[" + (i + 1) + "] " + type + " · " + meta.author + " · " + meta.title + " · " + section + " — "
      + text.split("\n")[0].slice(0, compact ? 125 : 400);
  }).join("\n");

  const lesson = !soft && move === "teach" && !compare && reference[0]?.meta.license === "original-summary"
    && /举例|例子|举个例|另一个|example|another one/i.test(question);
  const frame = compact ? [
    en ? "Talk to a friend. Use two plain English sentences. Their words are the only facts. Don't invent events."
      : "用两三句中文口语，直接回应对方最后的问题。只根据对方的原话，别替他编经历。假设和实际发生的事要分清。",
    en ? "Offer your own reading without roleplay." : "你和朋友谈哲学。说自己的理解，别表演角色。",
    soft && (en ? "Be gentle. Give no medical or dietary advice." : "语气温和，不提供医疗和饮食建议。"),
  ].filter(Boolean).join("\n") : dialogueFrame(persona, input, reference, soft);
  const system = [
    frame,
    !task && (en
      ? "Respect chronology, negation and who did what. A guess in the transcript is still a guess. Do not speak for others."
      : "区分人物、时间、条件和否定。对方最清楚自己的理由。只谈原话支持的可能性。遇到丧失，认真听，不代人说话。"),
    handoff && (en ? "Offer a fresh reading of the earlier account. Respond to its original question."
      : "对方请你换个角度谈前面那件事。回答最初的困惑，用上对方后来补充的细节。"),
    correction && (en ? "Accept the latest correction. Show what it changes in your understanding."
      : "以刚补充的事实为准。说明这改变了你的哪个判断。"),
    reference.length && (en ? "Only mark ideas you use with the corresponding number, e.g. [1]."
      : "借用资料时在相应句末标注序号，如[1]。"),
    evidence,
  ].filter(Boolean).join("\n");
  const turns = history(persona, input);
  const current = turns.pop()!;
  const develop = move === "observe" && turns.length > 0 && !handoff;
  const transcript = compact ? compactHistory(turns) : turns;
  const focus = !task && !soft && !compare && conversationalMove(speaker, en, correction ? "object" : develop ? "develop" : move);
  const interpersonal = !task && !soft && !compare && (move === "observe" || move === "object")
    && input.messages.some(m => m.role === "user" && /[他她]|家人|亲人|家里|朋友|同事|伴侣|同学|父母|亲戚|领导|室友|邻居|双方|对方|别人|\b(?:he|she|they|partner|friend|manager|coworker|colleague|family|parents)\b/i.test(m.content));
  const style = [
    focus,
    interpersonal && (en
      ? "People with opposite motives could do the same thing. What remains true without knowing their intent?"
      : "动机相反的人可能做出同一件事。意图未知，哪些判断仍然站得住？用这个角度回应对方的困惑。"),
    move === "reframe" && (en ? "Reply with the reformulated question itself." : "只写重新提出的问题，用问句收尾。"),
    handoff && (en ? "Answer the first question from this perspective." : "请直接用自己的视角回应前面那件事。"),
    turns.length && !handoff && (en ? "Answer the latest turn. Earlier interpretations can be wrong." : "优先回答对方这一轮的具体请求。前面的解读可以推翻。"),
    input.voice && (en ? "A short spoken reply, at most 30 words." : "电话里用一两句口语回答，40字以内。"),
    !input.voice && !task && !compare && !elaborate && move !== "reframe" && (en
      ? "Address the speaker as you. Offer a thought and a reason in under 50 words. Mark conjectures as such."
      : "称对方为你。抓住原话中的一个细节讲出理由。未知的动机保持未知，推断用假设语气，不添加场景。只写两三句口语，合计80字以内。"),
    reference.length && (en ? "Mark borrowed ideas with [1], [2] etc." : "使用材料请在句末标序号。"),
  ].filter(Boolean).join(" ");
  // A small model tends to treat its own guesses about another person as
  // confirmations. For a fresh assessment, reason from the account alone.
  // Keep the reply in context when the person is reacting to our words.
  const reassess = interpersonal && (engine === "llama.cpp" || engine === "deepseek") && turns.length > 0 && move === "observe"
    && !reference.length && !input.voice && !elaborate && !en && !isFollowUp(question) && question.length >= 12
    && !/你说|你刚|刚才你|你的|那句|你指|你认为|你觉得|同意|反驳|这句话|什么意思|举例|继续|为什么|改口/.test(question);
  const messages = lesson ? [
    {role:"system", content:[
      en ? "Help a reader understand the supplied concept. Follow the named author even if the current seat is different. Teach from the note in your own words. Do not attribute your examples to the reader."
        : "你在回答读者的概念问题。以资料中的作者和概念为准，忠实转述札记。生活例子是虚构的，不要把它说成读者本人的经历。",
      evidence,
    ].join("\n")},
    ...transcript,
    {role:"user", content:current.content + "\n" + (en
      ? "Explain " + reference[0].section + " based on note [1]. Summarize its central distinction in one sentence and cite it as [1]. Illustrate it with a fresh hypothetical scene. Explain how it fits. Three sentences."
      : "请依据札记[1]解释「" + reference[0].section + "」。先用自己的话说清其中的关键区别，句末标[1]。再举一个与上文不同的假想生活场景，说清它和概念的关系。只写三句。")},
  ] : reassess ? [
    {role:"system",content:"你是读者的哲学对谈者。" + lens(speaker, false) + "把意图留作未知量。对方明确说过的理由和更正优先。"},
    ...speakerRecord(transcript.filter(m => m.role === "user"), current.content, false,
      focus + "想象动机不同的人都可能这样做。仅靠行为无法确定动机，你会如何回应对方的困惑？直接用第二人称回答最后一问，80字以内。"),
  ] : [
    {role:"system", content:system},
    ...speakerRecord(transcript, compact ? excerpt(current.content, 600) : current.content, en, style),
  ];
  const output = engine === "embedded" ? smallModel(messages, signal, "", !task && !compare && !elaborate)
    : completion(await openStream(engine, messages, signal, meter), signal, engine === "deepseek" ? meter : undefined);

  // Hold only a possible unfinished reference, even when the brackets arrive separately.
  const refs = new Set<string>();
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
