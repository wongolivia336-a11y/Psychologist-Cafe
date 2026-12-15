import { retrieve, loadIndex } from "../rag/retrieve";
import { mentionedAuthors, rankConcepts } from "../library";
import type { Chunk, Retrieved } from "../rag/types";
import type { Persona } from "../personas";
import type { TurnInput, Source } from "./contract";

export function retrievalQuery(input: TurnInput) {
  const user = input.messages.filter(m => m.role === "user");
  const current = user.at(-1)!.content;
  // Resolve short references without dragging an earlier subject into every new question.
  const isFollowUp = (s: string) =>
    /^(?:那|这个|这种|它|然后|还有|后来|刚才|再|请|可以|能不能|能否|能|具体|接着|继续|多|详细|一点|一个|个|比如|呢|吗|吧|说|讲|解释|展开|例子|举|举例|什么意思|什么|为什么|怎么理解|怎么|换个说法|[\s，,？！？!。?])+$/.test(s);
  const previous = isFollowUp(current) ? user.slice(0, -1).reverse().find(m => !isFollowUp(m.content))?.content.slice(-120) : "";
  return [current.slice(-420), previous, input.memory?.object, input.dish?.colors.join(" ")]
    .filter(Boolean).join(" ");
}

export async function readForTurn(persona: Persona, input: TurnInput, signal: AbortSignal, lexicalOnly = false) {
  const query = retrievalQuery(input);
  const authors = persona.id === "all" ? mentionedAuthors(query) : [];
  const scope: string[] = authors.length ? authors : persona.corpus;
  const { chunks } = await loadIndex();
  const cards = chunks.filter(c => c.meta.license === "original-summary" && scope.includes(c.philosopher));
  const ranked = rankConcepts(cards, query);
  const hits = await retrieve(query, { philosophers: scope, topK: 24, signal, lexicalOnly });
  const seen = new Set<string>();
  const sources: Retrieved[] = [];

  function add(hit: Retrieved) {
    const key = hit.meta.sourceId + "/" + hit.section;
    if (!seen.has(key) && sources.length < 3) {
      seen.add(key);
      sources.push(hit);
    }
  }
  for (const card of ranked.slice(0, 2)) {
    const { tf: _tf, vec: _vec, len: _len, ...entry } = card;
    add({ ...entry, score: 1, via: ["concept"] });
  }
  for (const hit of hits) {
    if (hit.meta.license === "original-summary" && !hit.via.includes("vector")) continue;
    // A Chinese word such as 意识 within 意识形态 can retrieve unrelated German paragraphs.
    if (hit.meta.license === "public-domain" && ranked[0] && !ranked.slice(0, 2).some(c => c.philosopher === hit.philosopher)) continue;
    add(hit);
  }
  return sources;
}

export function readings(chunks: Chunk[], refs: string[]): Source[] {
  return chunks.map(({ id, section, meta, text }, i) => ({
    id, section, title: meta.title, author: meta.author, license: meta.license,
    sourcePage: meta.sourcePage?.startsWith("https://") ? meta.sourcePage : undefined,
    excerpt: meta.license === "licensed-private" ? "" : text.slice(0, 480),
    used: refs.includes(String(i + 1)),
  }));
}
