import { deepSeekModel, deepSeekUsage, maxOutput, type DeepSeekMeter } from "./deepseek";
import { compactHistory, excerpt, flashRecord, hasSupposition, speakerRecord } from "./grounding";
import { getVercelOidcToken } from "@vercel/oidc";
import { llamaPort, publicFlash } from "./provider";
import { embedded } from "./embedded";
import { z } from "zod";
import { localRequest } from "../local-worker";
import type { Persona } from "../personas";
import type { Retrieved } from "../rag/types";
import { dialogueFrame, readingMethod, turnStyle } from "../prompt";
import { conversationalMove, lens } from "./style";
import { history, verifiedReadings } from "./history";
import { asksPerspective, handoffIndex, isFollowUp } from "./perspective";
import type { TurnInput } from "./contract";

const delta = z.object({ choices: z.array(z.object({
  delta: z.object({ content: z.string().nullable().optional() }),
  finish_reason: z.string().nullable().optional(),
})) });

// Only these categories may reach production logs. Never log the provider
// payload: it can contain prompts, credentials or private material.
type FailureCode = "backend" | "connect" | "deadline" | "http" | "output_limit"
  | "filtered" | "provider_stop" | "missing_end" | "stream_read" | "invalid_frame" | "empty";
export class CompletionUnavailable extends Error {
  constructor(message: string, readonly code: FailureCode = "backend", readonly status?: number) {
    super(message);
    this.name = "CompletionUnavailable";
  }
}

const gatewayModel = "alibaba/qwen3.7-flash";
type Engine = "deepseek" | "gateway" | "llama.cpp" | "embedded";

async function openStream(engine: Exclude<Engine, "embedded">, messages: { role: string; content: string }[], signal: AbortSignal, meter?: DeepSeekMeter, personalKey?: string) {
  const remote = engine === "gateway";
  const headers = new Headers({ "Content-Type": "application/json" });
  if (engine === "deepseek") {
    // A personal key belongs to this one request. Never write it to process.env.
    const key = personalKey ?? process.env.DEEPSEEK_API_KEY?.trim();
    if (!key) throw new CompletionUnavailable("DeepSeek is not configured");
    const model = deepSeekModel();
    const body = JSON.stringify({ model, messages, stream: true, stream_options: {include_usage:true},
      max_tokens: maxOutput, thinking: {type:"disabled"} });
    if (publicFlash() && !personalKey && !meter) throw new Error("Missing Flash quota");
    const bytes = Buffer.byteLength(body);
    if (personalKey && bytes > 32 * 1024) throw new CompletionUnavailable("Input too long");
    await meter?.reserve(model, bytes, maxOutput);
    signal.throwIfAborted();
    headers.set("Authorization", "Bearer " + key);
    const deadline = AbortSignal.timeout(35_000);
    return fetch("https://api.deepseek.com/chat/completions", {
      method:"POST", redirect:"error", cache:"no-store", headers, body,
      signal:AbortSignal.any([signal, deadline]),
    }).catch(() => {
      signal.throwIfAborted();
      throw new CompletionUnavailable("Connection failed", deadline.aborted ? "deadline" : "connect");
    });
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
  return new CompletionUnavailable(status + " " + reason, "http", response.status);
}

async function* completion(response: Response, signal: AbortSignal, meter?: DeepSeekMeter) {
  if (!response.ok || !response.body) throw await failure(response);
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  let stopped = false;
  try {
    for (;;) {
      signal.throwIfAborted();
      const { done, value } = await reader.read().catch((err: unknown) => {
        signal.throwIfAborted();
        const timedOut = err instanceof Error && err.name === "TimeoutError";
        throw new CompletionUnavailable("Stream interrupted", timedOut ? "deadline" : "stream_read");
      });
      const lines = (buffer + (value ?? "")).split(/\r?\n/);
      buffer = done ? "" : lines.pop()!;
      for (const line of lines) {
        if (!line.startsWith("data:")) continue;
        const data = line.slice(5).trim();
        if (!data) continue;
        if (data === "[DONE]") return;
        const frame = JSON.parse(data);
        if (frame.error) throw new CompletionUnavailable("Provider stream error", "provider_stop");
        if (meter?.settle && frame.usage) {
          meter.settle(deepSeekModel(), deepSeekUsage.parse(frame.usage), String(frame.model || ""));
        }
        const choice = delta.parse(frame).choices[0];
        if (!choice) continue; // Usage-only frames have no choices.
        const reason = choice.finish_reason;
        if (reason && reason !== "stop" && reason !== "length")
          throw new CompletionUnavailable("Incomplete answer", reason === "content_filter" ? "filtered" : "provider_stop");
        if (choice.delta.content) yield choice.delta.content;
        if (reason === "length") throw new CompletionUnavailable("Incomplete answer", "output_limit");
        if (reason === "stop") stopped = true;
      }
      if (done) {
        // A normal stop is authoritative even without the optional usage tail.
        if (stopped) return;
        throw new CompletionUnavailable("Truncated completion", "missing_end");
      }
    }
  } catch (error) {
    signal.throwIfAborted();
    if (error instanceof CompletionUnavailable) throw error;
    throw new CompletionUnavailable("Invalid completion stream", "invalid_frame");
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
  signal: AbortSignal, onText: (text: string) => void, meter?: DeepSeekMeter, personalKey?: string,
) {
  const { speaker, compare, elaborate, task, move, correction, question, challenge, concept } = turnStyle(persona, input);
  const en = input.language === "en";
  const compact = engine === "embedded";
  const boundary = handoffIndex(input.messages);
  const handoff = boundary > 0 && asksPerspective(question)
    && !input.messages.slice(boundary, -1).some(m => m.role === "assistant" && verifiedReadings(persona, m)?.lookupOnly === false);
  const inherited = boundary > 0;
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
  ].filter(Boolean).join("\n") : dialogueFrame(persona, input, reference, soft, engine !== "deepseek");
  const system = [
    frame,
    compact && !task && (en
      ? "Preserve who did what to whom, when, negations and quantities. Your earlier reading is fallible. Carry the latest update into your next thought. Never invent your own previous words."
      : "按原话分清谁对谁做了什么、时间、数字、假设和否定。让最近补充的细节实际改变你的推理。你以前的猜测不算事实，别虚构先前说过的话。遇到丧失，认真听，不代人说话。"),
    inherited && (en
      ? "The earlier story and amendments are the speaker's account at another seat. Accept the updated facts silently. Only assistant messages here can be your past words. Never take ownership of another interpretation."
      : "前情是来访者在别席的原话，可能有假设。以最新更正为准，无需表态改口。只有本席助手的发言才是你说过的话。不要认领别人的判断。"),
    handoff && (en
      ? "This is your first turn. Read the original dilemma independently. Start with a concrete detail and make one new inference. Do not introduce yourself."
      : "你第一次开口。直接从一个确实说过的细节切入，独立回应起初的困惑。省去自我介绍、复述、道歉和改口。"),
    compact && correction && (en ? "Accept the latest correction. Show what it changes in your understanding."
      : "以刚补充的事实为准。说明这改变了你的哪个判断。"),
    reference.length && (en ? "Readings follow. Cite only ideas you use, e.g. [1]. These are not the speaker’s account."
      : "以下是阅读材料，其中的举例与来访者无关。借用观点时在相应句末标注序号，如[1]。"),
    evidence,
  ].filter(Boolean).join("\n");
  const turns = history(persona, input);
  const current = turns.pop()!;
  // Applying a reading to someone's story asks about the fit of a concept,
  // not for an invented illustration. A challenge to our own words still
  // needs the signed answer being challenged.
  const applyReading = engine === "deepseek" && !task && !soft && !compare && !challenge
    && !lesson && reference.length > 0 && turns.some(m => m.role === "user")
    && (concept || asksPerspective(question) || /这件事|我的事|这个例子|my (?:case|story)|this situation/i.test(question))
    && (concept || /解释|说明|怎么理解|适用|概念|怎么用|套用|能用|\b(?:explain|apply|account for|fit)\b/i.test(question))
    && !/你.{0,5}(?:刚才|上次|说的)|你(?:说过|提到)|you (?:said|mentioned|called)/i.test(question);
  const transcript = compact ? compactHistory(turns)
    : applyReading ? turns.filter(m => m.role === "user") : turns;
  const focus = !task && !soft && !compare && conversationalMove(speaker, en, correction ? "object" : move);
  const interpersonal = !task && !soft && !compare && (move === "observe" || move === "object")
    && input.messages.some(m => m.role === "user" && /[他她]|家人|亲人|家里|朋友|同事|伴侣|同学|父母|亲戚|领导|室友|邻居|双方|对方|别人|\b(?:he|she|they|partner|friend|manager|coworker|colleague|family|parents)\b/i.test(m.content));
  const style = [
    compact && focus,
    move === "reframe" && (en ? "Reply with the reformulated question itself." : "只写重新提出的问题，用问句收尾。"),
    handoff && (en ? "Answer the first question from this perspective." : "请直接用自己的视角回应前面那件事。"),
    turns.length && !handoff && (en ? "Answer the latest turn. Earlier interpretations can be wrong." : "优先回答对方这一轮的具体请求。前面的解读可以推翻。"),
    input.voice && (en ? "A short spoken reply, at most 30 words." : "电话里用一两句口语回答，40字以内。"),
    !input.voice && engine === "deepseek" && (compare || elaborate || task) && (en
      ? "Answer the question first, then one concrete example. Finish in under 125 words. Paraphrase rather than placing a translation in quotation marks."
      : "先说清关键区别或结论，再用一个具体例子检验。控制在180字以内，完整收束。外语原著用自己的话转述，译意不加引号冒充原话。"),
    engine !== "deepseek" && !input.voice && !task && !compare && !elaborate && move !== "reframe" && (en
      ? "Offer one thought in under 50 words. Follow the speaker's reason when given. Let uncertainty show in your phrasing. Skip procedural commentary."
      : "从当事人讲过的细节说出自己的看法。说到猜想时语气自然留一点余地。直接接话，省略分析步骤、免责声明和例行反问。80字以内。"),
    engine === "deepseek" && !task && !soft && !compare && [
      !input.voice && !elaborate && move !== "reframe" && (en
        ? "One thought, under 60 words. No name or jargon."
        : "只说一个想法，两三句，80字以内。不报姓名，省去分析步骤。"),
      turns.filter(t => t.role === "user").length > 1 && (en
        ? "Use the latest relevant detail to test the idea. What difference does it make?"
        : "让最近补充的一个具体细节参与推理，说清它怎样影响判断。"),
      // Evidence about a hypothetical premise cannot establish a personal event.
      // Give priority to conditional reasoning over the ordinary observational task.
      applyReading ? (en
        ? "Explain the concept, then test it against a reported detail. Where a necessary condition is missing, name the limit. Do not illustrate it with a scene or bodily sensation attributed to the person."
        : "用自己的话讲清概念，拿原话里一个已知细节检验它。概念需要而当事人没说过的条件，就是解释的限度。宁可说这里用不上，也别把比喻、身体反应或例子写到对方身上。")
        : !(move === "observe" && hasSupposition(question)) && readingMethod(persona, input, soft),
      en ? "Anchor the reading in one literal detail. Check every claim about the speaker or other people against their actual words. Keep agency and frequency exact, leave unknowns open and use no forced-choice questions."
        : "先默读原话，圈定一个能逐字找到的细节，围绕它提出自己的见解。事实只限这段原话。逐一核对人、动作、次数及归属，谁做的若没说就留空。猜想只解释已有事实，不新增事件。不要给出二选一逼问。",
      hasSupposition(question) && (en
        ? "Keep the imagined part conditional throughout. No claim that it happened."
        : "从假设成立会怎样直接回答，保留条件语气。假设不证明本人经历过它，不能从中摘出半句当作事实。"),
    ].filter(Boolean).join(" "),
    reference.length && (en ? "Mark borrowed ideas with [1], [2] etc." : "使用材料请在句末标序号。"),
  ].filter(Boolean).join(" ");
  // A small model tends to treat its own guesses about another person as
  // confirmations. For a fresh assessment, reason from the account alone.
  // Keep the reply in context when the person is reacting to our words.
  const reassess = interpersonal && engine === "llama.cpp" && turns.length > 0 && move === "observe"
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
    {role:"system",content:"你是读者的哲学对谈者。" + lens(speaker, false) + "以对方讲过的事为依据，明确说过的理由和更正优先。"},
    ...speakerRecord(transcript.filter(m => m.role === "user"), current.content, false,
      focus + "依照原话直接回答最后一问。猜想用假设语气，80字以内。"),
  ] : [
    {role:"system", content:system},
    ...engine === "deepseek"
      ? flashRecord(transcript, current.content, en, style)
      : speakerRecord(transcript, compact ? excerpt(current.content, 600) : current.content, en, style),
  ];
  const output = engine === "embedded" ? smallModel(messages, signal, "", !task && !compare && !elaborate)
    : completion(await openStream(engine, messages, signal, meter, personalKey), signal, engine === "deepseek" ? meter : undefined);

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
  if (!started) throw new CompletionUnavailable("Empty completion", "empty");
  if (tail) onText(tail);
  return [...refs];
}
