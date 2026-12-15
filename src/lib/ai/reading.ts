import { retrieve } from "../rag/retrieve";
import { tokenize } from "../rag/tokenize";
import type { Retrieved } from "../rag/types";
import type { Persona } from "../personas";
import type { TurnInput, Source } from "./contract";

export function retrievalQuery(input: TurnInput) {
  const user = input.messages.filter(m => m.role === "user");
  const current = user.at(-1)!.content;
  // Resolve short references without dragging an earlier subject into every new question.
  const followUp = /^(那|它|这[个件种]|然后|还有呢|比如|接着|怎么说|具体|再说|继续|为什么|后来|刚才)/.test(current);
  const previous = followUp ? user.at(-2)?.content.slice(-120) : "";
  return [current.slice(-420), previous, input.memory?.object, input.dish?.colors.join(" ")]
    .filter(Boolean).join(" ");
}

export async function readForTurn(persona: Persona, input: TurnInput, signal: AbortSignal) {
  const query = retrievalQuery(input);
  const hits = await retrieve(query, { philosophers: persona.corpus, topK: 10, signal });
  const terms = tokenize(query).filter(t => t.length > 1);
  const seen = new Set<string>();
  const sources: Retrieved[] = [];
  for (const hit of hits) {
    const key = hit.meta.sourceId + "/" + hit.section;
    if (seen.has(key)) continue;
    if (hit.meta.license === "original-summary" && !hit.via.includes("vector")) {
      const labels = [hit.section, ...hit.tags].join(" ");
      if (!terms.some(t => labels.includes(t))) continue;
    }
    seen.add(key);
    sources.push(hit);
    if (sources.length === 3) break;
  }
  return sources;
}

export function readings(chunks: Retrieved[], refs: string[]): Source[] {
  return chunks.map(({ id, section, meta, text }, i) => ({
    id, section, title: meta.title, author: meta.author, license: meta.license,
    sourcePage: meta.sourcePage?.startsWith("https://") ? meta.sourcePage : undefined,
    excerpt: meta.license === "licensed-private" ? "" : text.replace(/\s+/g, " ").slice(0, 480),
    used: refs.includes(String(i + 1)),
  }));
}
