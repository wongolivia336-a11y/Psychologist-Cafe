import type { Persona } from "./personas";
import { SHARED_FRAME } from "./personas";
import type { Retrieved } from "./rag/types";
import type { TurnInput } from "./ai/contract";
import { SOFT_NOTE } from "./safety";

export function formatSources(chunks: Retrieved[]) {
  return chunks.map(({ meta, section, text }, i) => {
    const type = meta.license === "original-summary" ? "编辑札记" : "原著";
    return `[${i + 1}] ${type} · ${meta.author}《${meta.title}》 ${section}\n${text.slice(0, 1350)}`;
  }).join("\n\n");
}

export function buildSystem(persona: Persona, sources: Retrieved[], soft: boolean) {
  return [
    SHARED_FRAME, persona.system, soft ? SOFT_NOTE : "",
    sources.length ? "本轮参考资料\n" + formatSources(sources) : "本轮没有相关资料，sourceRefs 留空。",
  ].filter(Boolean).join("\n\n");
}

// Keep every client-supplied field at user privilege, including the description of an object.
export function currentMessage(input: TurnInput) {
  const { dish, memory, notes } = input;
  const context = dish || memory || notes.length
    ? `同桌带来的材料（仅作背景）\n${JSON.stringify({ dish, memory, notes })}\n\n` : "";
  return context + input.messages.at(-1)!.content;
}
