import { APIError } from "@anthropic-ai/sdk";
import { crisisMessage, detectCrisis, StreamingFilter } from "../safety";
import type { Persona } from "../personas";
import type { StreamEvent, TurnInput } from "./contract";
import { signReply } from "./history";
import { localReply } from "./local";
import { compose } from "./model";
import { readForTurn, readings } from "./reading";

type Emit = (event: StreamEvent) => void;

export function routeTurn(input: TurnInput) {
  const text = input.messages.at(-1)!.content;
  const risk = detectCrisis([input.memory?.label, input.memory?.object, text].filter(Boolean).join("\n")).level;
  if (risk === "hard") return "crisis";
  if (/^(?:我|请|先|想|现在|暂时|就|让我们|我们|只想|一起|今天|，|\s){0,8}(?:不想说话|不说话|不用回答|不用回复|沉默|安静一会|静一静|静静坐)(?:[儿吧了。！\s]|一会|一下|[，,]|$)/.test(text)) return "quiet";
  return risk === "soft" ? "gentle" : "discuss";
}

export async function runTurn(
  persona: Persona, input: TurnInput, signal: AbortSignal, emit: Emit,
  { route = routeTurn(input), localOnly = false }: { route?: ReturnType<typeof routeTurn>; localOnly?: boolean } = {},
) {
  signal.throwIfAborted();
  if (route === "crisis" || route === "quiet") {
    emit({ event: "text", data: { text: route === "crisis" ? crisisMessage() : "（我们安静地坐了一会儿。）" } });
    emit({ event: "done", data: { mode: route } });
    return;
  }

  const soft = route === "gentle";
  const sources = await readForTurn(persona, input, signal, localOnly);
  signal.throwIfAborted();
  let filter = new StreamingFilter();
  let sent = "";
  const publish = (text: string) => {
    if (!text || signal.aborted) return;
    sent += text;
    emit({ event: "text", data: { text } });
  };

  let mode: "local" | "live" | "fallback" = "local";
  let refs: string[] = [];
  if (!localOnly && process.env.ANTHROPIC_API_KEY) {
    try {
      refs = await compose(persona, input, sources, soft, signal, delta => publish(filter.push(delta)));
      mode = "live";
    } catch (error) {
      signal.throwIfAborted();
      // Never splice a local ending onto a partial model reply.
      if (sent || !(error instanceof APIError)) throw error;
      console.warn("[chat] provider unavailable", error.status);
      filter = new StreamingFilter();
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
  if (!sent.trim()) publish("我们先在这里停一停。");
  if (sources.length) emit({ event: "sources", data: readings(sources, refs) });
  emit({ event: "done", data: { mode, receipt: mode === "live" ? signReply(persona, sent) : undefined } });
}
