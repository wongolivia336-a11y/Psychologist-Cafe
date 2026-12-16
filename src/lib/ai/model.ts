import { anthropic, MODEL } from "../claude";
import { buildSystem } from "../prompt";
import type { Persona } from "../personas";
import type { Retrieved } from "../rag/types";
import type { TurnInput } from "./contract";
import { history } from "./history";
import { TURN_PLAN_TOOL, TurnPlanSchema, normalizeTurnPlan, renderTurnPlan } from "./turn-plan";

export async function compose(
  persona: Persona, input: TurnInput, sources: Retrieved[], soft: boolean,
  signal: AbortSignal, onText: (delta: string) => void,
) {
  const stream = anthropic().messages.stream({
    model: MODEL,
    max_tokens: 1500,
    system: buildSystem(persona, sources, soft, input),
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
    onText(next.slice(prefix.length));
    prefix = next;
  });

  const message = await stream.finalMessage();
  signal.throwIfAborted();
  const tool = message.content.find(block => block.type === "tool_use");
  if (!tool || tool.name !== TURN_PLAN_TOOL.name || !TurnPlanSchema.safeParse(tool.input).success) {
    throw new Error("Incomplete turn");
  }
  const plan = normalizeTurnPlan(tool.input, sources.length);
  const text = renderTurnPlan(plan, input.language === "en");
  if (!text.startsWith(prefix)) throw new Error("Inconsistent turn");
  onText(text.slice(prefix.length));
  return plan.sourceRefs;
}
