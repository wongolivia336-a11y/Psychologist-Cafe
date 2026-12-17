import type { Retrieved } from "../rag/types";
import type { Persona } from "../personas";
import type { TurnInput } from "./contract";
import { signReply, verifiedReadings } from "./history";
import { resolveReadings } from "./reading";

const isWork = (s: Retrieved) => ["reading-guide", "public-domain"].includes(s.meta.license);

export function replyReceipt(persona: Persona, answer: string, sources: Retrieved[], refs: string[], lookupOnly = false) {
  const cited = sources.filter((_, i) => refs.includes(String(i + 1)));
  const related = sources.filter(s => isWork(s) && !cited.includes(s));
  return signReply(persona, answer, cited.map(s => s.id), related.map(s => s.id), lookupOnly);
}

// Never retroactively attribute a generated observation to the nearest search result.
// A citation and a suggested reading are different even when both are on the table.
export async function previousEvidence(persona: Persona, input: TurnInput) {
  const prior = input.messages.at(-2);
  if (prior?.role !== "assistant") return;
  const receipt = verifiedReadings(persona, prior);
  if (!receipt) return { sources: [], cited: [] };
  const sources = await resolveReadings([...receipt.cited, ...receipt.related], input.language === "en");
  return { sources, cited: receipt.cited };
}

export function sourceAnswer(sources: Retrieved[], cited: string[], en: boolean) {
  const used = sources.filter(s => cited.includes(s.id));
  const direct = used.filter(isWork);
  const guides = sources.filter(s => isWork(s) && !cited.includes(s.id) &&
    !direct.some(d => d.philosopher === s.philosopher));
  const notes = used.filter(s => !isWork(s));
  const location = (s: Retrieved) => [s.meta.author, s.meta.title, s.section].join(" · ");
  const items = [...direct, ...notes, ...guides];
  if (!items.length) return {
    text: en ? "I can’t trace that to a passage. I’d treat it as an interpretation."
      : "这句话我找不到可核对的原文，只能当作一种解读。",
    items, refs: [],
  };
  const text = [
    en ? "The wording is my own." : "刚才那句话是我的解读。",
    ...direct.map(s => (en ? "Based on · " : "依据 · ") +
      (s.meta.license === "reading-guide" ? (en ? "Reading guide · " : "章节导读 · ") : "") + location(s)),
    ...notes.map(s => (en ? "Editorial note · " : "编辑札记 · ") + s.meta.author + " · " + s.section),
    ...guides.map(s => (en ? "Related reading · " : "延伸阅读 · ") + location(s)),
  ].join("\n\n");
  return { text, items, refs: items.map((_, i) => String(i + 1)) };
}
