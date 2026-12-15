import { guestById, guests, type GuestId } from "./guests";
import type { Chunk } from "./rag/types";

export type Concept = Pick<Chunk, "id" | "section" | "text" | "tags" | "philosopher"> & {
  question: string;
  sourcePage?: string;
};

export function catalogue(chunks: Chunk[]): Concept[] {
  return chunks.flatMap(({ id, philosopher, section, tags, text, question, meta }) =>
    meta.license === "original-summary" && question && guestById(philosopher)
      ? [{ id, philosopher, section, tags, text, question, sourcePage: meta.sourcePage }]
      : []);
}

export function drawQuestion(cards: Concept[], scope: GuestId, previous: string) {
  const pool = cards.filter(card => (scope === "all" || card.philosopher === scope) && card.question !== previous);
  return pool[Math.floor(Math.random() * pool.length)]?.question;
}

function norm(value: string) {
  return value.toLowerCase().replace(/[\s，。！？、：「」,.:?!“”《》·-]/g, "");
}

export function mentionedAuthors(text: string) {
  const query = norm(text);
  return guests.filter(guest => [guest.short, guest.latin, guest.latin.split(" ").at(-1)!]
    .some(name => query.includes(norm(name)))).map(g => g.id);
}

// Use the same ranking for typed questions and a click from the index.
// A direct match should survive a longer query, even after switching subjects.
export function rankConcepts<T extends Pick<Chunk, "section" | "tags" | "question" | "philosopher">>(cards: T[], input: string) {
  const query = norm(input);
  const authors = mentionedAuthors(input);
  return cards.map(card => {
    const direct = card.question && query.includes(norm(card.question));
    const exact = query.includes(norm(card.section));
    const matches = card.tags.filter(tag => query.includes(norm(tag)));
    const score = direct ? 1000 : exact ? 100 : matches.reduce((s, tag) => s + Math.min(tag.length, 5), 0);
    const named = authors.some(id => id === card.philosopher) && query.length <= 10;
    return { card, score: score || (named ? 1 : 0) };
  }).filter(hit => hit.score > 0).sort((a, b) => b.score - a.score).map(hit => hit.card);
}
