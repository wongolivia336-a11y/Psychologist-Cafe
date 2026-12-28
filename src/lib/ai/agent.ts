import { signReply, verifiedReadings } from "./history";
import { changesTopic, asksPerspective } from "./perspective";
import { APIError } from "@anthropic-ai/sdk";
import { crisisMessage, detectCrisis, findBanned, StreamingFilter } from "../safety";
import type { Persona } from "../personas";
import type { StreamEvent, TurnInput } from "./contract";
import { previousEvidence, replyReceipt, sourceAnswer } from "./provenance";
import { localReply } from "./local";
import { compose } from "./model";
import { composeChat, CompletionUnavailable } from "./chat-completions";
import { provider } from "./provider";
import { activeMessages, isFollowUp, asksForSource, memoryLookup, refersToPreviousSource } from "./context";
import { selectReadings, readings, type Ranking } from "./reading";
import type { Retrieved } from "../rag/types";

type Emit = (event: StreamEvent) => void;

export function routeTurn(input: TurnInput) {
  const text = input.messages.at(-1)!.content;
  const risk = detectCrisis(changesTopic(text) ? text : [input.memory?.label, input.memory?.object, text].filter(Boolean).join("\n")).level;
  if (risk === "hard") return "crisis";
  if (/^(?:let[’\x27]s sit (?:quietly|in silence)|no reply|just sit with me|don[’\x27]t reply)[.! ]*$/i.test(text.trim())) return "quiet";
  if (/^(?:我|请|先|想|现在|暂时|就|让我们|我们|只想|一起|今天|，|\s){0,8}(?:不想说话|不说话|不用回答|不用回复|沉默|安静一会|静一静|静静坐)(?:[儿吧了。！\s]|一会|一下|[，,]|$)/.test(text)) return "quiet";
  return risk === "soft" ? "gentle" : "discuss";
}

export async function runTurn(
  persona: Persona, input: TurnInput, signal: AbortSignal, emit: Emit,
  { route = routeTurn(input), localOnly = false, allowRemote }: {
    route?: ReturnType<typeof routeTurn>; localOnly?: boolean; allowRemote?: () => Promise<boolean>;
  } = {},
) {
  signal.throwIfAborted();
  if (route === "crisis" || route === "quiet") {
    const quiet = input.language === "en" ? "(We sit quietly for a moment.)" : "（我们安静地坐了一会儿。）";
    const text = route === "quiet" ? quiet : input.language === "en"
      ? "I’m here with you. Are you safe right now? If you might be in immediate danger, please call local emergency services and reach out to someone nearby who can stay with you."
      : crisisMessage();
    emit({ event: "text", data: { text, silent: route === "quiet" } });
    emit({ event: "done", data: { mode: route } });
    return;
  }

  input = { ...input, messages: activeMessages(input.messages) };
  const question = input.messages.at(-1)!.content.trim();
  if (changesTopic(question)) input = { ...input, memory: null, dish: null, notes: [] };
  else if (asksPerspective(question)) input = { ...input, notes: [] };
  const soft = route === "gentle";
  if (!soft && input.dish && !input.dish.items.length && !input.dish.note &&
      /(?:图片|照片|这张图|图里|图中|图上).*(?:什么|是谁|看到了|哪种)|(?:what|who).*(?:photo|image|picture)/i.test(question)) {
    const palette = input.dish.colors.join("、");
    const text = input.language === "en" ? "I only have the photo’s colors" + (palette ? " — " + palette : "") + ". What’s in the picture?"
      : "我只能看到这张照片的取色结果" + (palette ? "（" + palette + "）" : "") + "。画面里有什么？";
    emit({ event: "text", data: { text } });
    emit({ event: "done", data: { mode: "local" } });
    return;
  }
  const remembered = !soft && memoryLookup(persona.id, input);
  if (remembered) {
    const missing = input.language === "en" ? "I can’t confirm that detail." : "我没法确认这个细节。";
    const text = findBanned(remembered).length ? missing : remembered;
    const receipt = signReply(persona, text, [], [], true, true);
    emit({ event: "text", data: { text } });
    emit({ event: "done", data: { mode: "memory", receipt } });
    return;
  }
  const lookup = !soft && asksForSource(question);
  if (lookup && verifiedReadings(persona, input.messages.at(-2))?.recall) {
    const text = input.language === "en"
      ? "I was checking your own account. That wasn’t a quotation from a philosopher."
      : "我刚才在核对你提供的信息，没有引用哲学家的原文。";
    emit({ event: "text", data: { text } });
    emit({ event: "done", data: { mode: "local" } });
    return;
  }
  // Local recall and provenance never consume a visitor's model allowance.
  localOnly = lookup || localOnly || (allowRemote !== undefined && !await allowRemote());
  const engine = localOnly ? undefined : provider();
  let sources: Retrieved[] = [];
  let cited: string[] = [];
  let ranking: Ranking = "local";
  let encoded = false;
  try {
    const previous = (lookup || refersToPreviousSource(question)) && await previousEvidence(persona, input);
    if (previous) ({ sources, cited } = previous);
    else if (!lookup || input.messages.length > 1) {
      ({ sources, ranking, encoded } = await selectReadings(persona, input, signal, localOnly));
    }
  } catch (error) {
    signal.throwIfAborted();
    if (!engine && !lookup) throw error;
    // An unavailable index must not take the live conversation down with it.
    console.warn("[chat] reading unavailable", error instanceof Error ? error.name : "unknown");
    ranking = "unavailable";
  }
  signal.throwIfAborted();
  if (lookup) {
    const { text, items, refs } = sourceAnswer(sources, cited, input.language === "en");
    emit({ event: "text", data: { text } });
    if (items.length) emit({ event: "sources", data: readings(items, refs) });
    const originalRefs = sources.flatMap((s, i) => cited.includes(s.id) ? [String(i + 1)] : []);
    const receipt = replyReceipt(persona, text, sources, originalRefs, true);
    emit({ event: "done", data: { mode: "local", receipt } });
    return;
  }
  let filter = new StreamingFilter(input.voice);
  let sent = "";
  const publish = (text: string) => {
    if (!text || signal.aborted) return;
    sent += text;
    emit({ event: "text", data: { text } });
  };

  let mode: "local" | "live" | "fallback" = "local";
  let refs: string[] = [];
  const card = sources[0];
  const examples = !soft && card?.meta.license === "original-summary" &&
    /举.{0,6}例|例子|例说明|example|another one/i.test(question) &&
    !/比较|对比|区别|原著|出处|compare|contrast|source/i.test(question);
  const editorial = examples && (!engine || engine === "embedded" || engine === "llama.cpp")
    ? card.text.split(/\n\s*\n/).filter(Boolean) : [];
  if (editorial.length > 1) {
    const earlier = input.messages.filter(m => m.role === "assistant");
    const scene = editorial.slice(1).find(e => !earlier.some(m => m.content.includes(e))) ?? editorial[1];
    const label = input.language === "en" ? "Reading note · " : "札记 · ";
    publish(filter.push(isFollowUp(question) ? scene : label + card.section + "\n\n" + scene + "\n\n" + editorial[0]));
    refs = ["1"];
  } else if (engine) {
    try {
      const stream = (delta: string) => publish(filter.push(delta));
      refs = engine === "anthropic"
        ? await compose(persona, input, sources, soft, signal, stream)
        : await composeChat(engine, persona, input, sources, soft, signal, stream);
      mode = "live";
    } catch (error) {
      signal.throwIfAborted();
      // Never splice a local ending onto a partial model reply.
      if (sent || !(error instanceof APIError || error instanceof CompletionUnavailable)) throw error;
      console.warn("[chat] provider unavailable", engine, error instanceof APIError ? error.status : error.message);
      filter = new StreamingFilter(input.voice);
      mode = "fallback";
    }
  }
  if (!refs.length && mode !== "live") {
    const response = localReply(persona, input, sources, soft);
    publish(filter.push(response.text));
    refs = response.refs;
  }
  publish(filter.flush());
  if (filter.violations.length) refs = [];
  if (!sent.trim() && mode === "live" && !filter.violations.length) throw new Error("Empty model response");
  if (!sent.trim()) publish(input.language === "en" ? "Let’s pause here for a moment." : "我们先在这里停一停。");
  if (sources.length) emit({ event: "sources", data: readings(sources, refs) });
  emit({ event: "done", data: { mode, ranking, encoded, provider: mode === "live" ? engine : undefined,
    receipt: mode === "live" || refs.length
      ? replyReceipt(persona, sent, filter.violations.length ? [] : sources, refs, mode !== "live") : undefined } });
}
