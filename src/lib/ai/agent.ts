import { APIError } from "@anthropic-ai/sdk";
import { crisisMessage, detectCrisis, findBanned, StreamingFilter } from "../safety";
import type { Persona } from "../personas";
import type { StreamEvent, TurnInput } from "./contract";
import { previousEvidence, replyReceipt, sourceAnswer } from "./provenance";
import { localReply } from "./local";
import { compose } from "./model";
import { composeChat, CompletionUnavailable } from "./chat-completions";
import { provider } from "./provider";
import { asksForSource, memoryLookup, refersToPreviousSource } from "./context";
import { selectReadings, readings, type Ranking } from "./reading";
import type { Retrieved } from "../rag/types";

type Emit = (event: StreamEvent) => void;

export function routeTurn(input: TurnInput) {
  const text = input.messages.at(-1)!.content;
  const risk = detectCrisis([input.memory?.label, input.memory?.object, text].filter(Boolean).join("\n")).level;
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

  const soft = route === "gentle";
  const remembered = !soft && memoryLookup(persona.id, input);
  if (remembered && !findBanned(remembered).length) {
    emit({ event: "text", data: { text: remembered } });
    emit({ event: "done", data: { mode: "memory" } });
    return;
  }
  const question = input.messages.at(-1)!.content.trim();
  const lookup = !soft && asksForSource(question);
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
  if (engine) {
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
  if (mode !== "live") {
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
