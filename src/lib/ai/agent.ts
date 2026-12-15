import { anthropic, MODEL } from "../claude";
import { buildSystem } from "../prompt";
import { crisisMessage, detectCrisis, StreamingFilter } from "../safety";
import type { Persona } from "../personas";
import type { StreamEvent, TurnInput } from "./contract";
import { history, signReply } from "./history";
import { localReply } from "./local";
import { readForTurn, readings } from "./reading";
import { TURN_PLAN_TOOL, TurnPlanSchema, normalizeTurnPlan, renderTurnPlan } from "./turn-plan";

type Emit = (event: StreamEvent) => void;

export function routeTurn(input: TurnInput) {
  const text = input.messages.at(-1)!.content;
  const risk = detectCrisis([input.memory?.label, input.memory?.object, text].filter(Boolean).join("\n")).level;
  if (risk === "hard") return "crisis";
  if (/^(?:我|请|先|想|现在|暂时|就|让我们|我们|只想|一起|今天|，|\s){0,8}(?:不想说话|不说话|不用回答|不用回复|沉默|安静一会|静一静|静静坐)(?:[儿吧了。！\s]|一会|一下|[，,]|$)/.test(text)) return "quiet";
  return risk === "soft" ? "gentle" : "discuss";
}

export async function runTurn(persona: Persona, input: TurnInput, signal: AbortSignal, emit: Emit) {
  signal.throwIfAborted();
  const route = routeTurn(input);
  if (route === "crisis" || route === "quiet") {
    emit({ event: "text", data: { text: route === "crisis" ? crisisMessage() : "（我们安静地坐了一会儿。）" } });
    emit({ event: "done", data: { mode: route } });
    return;
  }

  const soft = route === "gentle";
  const sources = soft ? [] : await readForTurn(persona, input, signal);
  signal.throwIfAborted();
  const filter = new StreamingFilter();
  let sent = "";
  const publish = (text: string) => {
    if (!text || signal.aborted) return;
    sent += text;
    emit({ event: "text", data: { text } });
  };

  const live = Boolean(process.env.ANTHROPIC_API_KEY);
  let refs: string[];
  if (live) {
    const stream = anthropic().messages.stream({
      model: MODEL,
      max_tokens: 650,
      system: buildSystem(persona, sources, soft),
      tools: [TURN_PLAN_TOOL],
      tool_choice: { type: "tool", name: "compose_turn", disable_parallel_tool_use: true },
      messages: history(persona, input),
    }, { signal });

    // The SDK supplies cumulative JSON snapshots. Pass only new observation text through
    // the sentence buffer. Neither raw tool arguments nor rejected words enter the SSE stream.
    let prefix = "";
    let raw = "";
    stream.on("inputJson", (delta, snapshot) => {
      raw += delta;
      let observation = (snapshot as { observation?: unknown } | null)?.observation;
      // SDK 0.72 omits an unfinished string. Close just that string and its top-level
      // object, deferring partial escape sequences to the next event.
      if (observation === undefined) {
        try { observation = JSON.parse(raw + '"}').observation; }
        catch { return; }
      }
      const partial = TurnPlanSchema.shape.observation.safeParse(observation);
      if (!partial.success || !partial.data?.startsWith(prefix)) return;
      const next = partial.data.replace(/[\uD800-\uDBFF]$/, "");
      publish(filter.push(next.slice(prefix.length)));
      prefix = next;
    });

    const message = await stream.finalMessage();
    signal.throwIfAborted();
    const tool = message.content.find(block => block.type === "tool_use");
    if (!tool || tool.name !== TURN_PLAN_TOOL.name || !TurnPlanSchema.safeParse(tool.input).success) {
      throw new Error("Incomplete turn");
    }
    const plan = normalizeTurnPlan(tool.input, sources.length);
    const text = renderTurnPlan(plan);
    if (!text.startsWith(prefix)) throw new Error("Inconsistent turn");
    publish(filter.push(text.slice(prefix.length)));
    refs = plan.sourceRefs;
  } else {
    const response = localReply(persona, input, sources, soft);
    publish(filter.push(response.text));
    refs = response.refs;
  }
  publish(filter.flush());
  if (filter.violations.length) refs = [];
  if (!sent.trim()) publish("我们先在这里停一停。");
  if (sources.length) emit({ event: "sources", data: readings(sources, refs) });
  emit({ event: "done", data: { mode: live ? "live" : "local", receipt: signReply(persona, sent) } });
}
