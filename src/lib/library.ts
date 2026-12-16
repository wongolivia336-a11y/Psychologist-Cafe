import { englishNotes } from "./english-notes";
import { guestById, guests, type GuestId } from "./guests";
import type { Chunk } from "./rag/types";
import { topics, sceneScore } from "./topics";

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
  const query = norm(text.normalize("NFD").replace(/\p{M}/gu, ""));
  return guests.filter(guest => [guest.id, guest.short, guest.latin, guest.latin.split(" ").at(-1)!]
    .some(name => query.includes(norm(name)))).map(g => g.id);
}

// Use the same ranking for typed questions and a click from the index.
// A direct match should survive a longer query, even after switching subjects.
export function scoreConcepts<T extends Pick<Chunk, "section" | "tags" | "question" | "philosopher">>(cards: T[], input: string) {
  const query = norm(input);
  const authors = mentionedAuthors(input);
  const cues = topics(input);
  const fold = (s: string) => s.toLowerCase().replace(/’/g, "'").replace(/[^\p{L}']+/gu, " ").trim();
  const inputWords = " " + fold(input) + " ";
  const weakTags = new Set(["别人", "想到", "应该", "需要", "过去", "明天", "以后", "记得", "得到", "失去", "决定", "选择", "期待", "说出口", "注意", "关系", "意思"]);
  return cards.map(card => {
    const english = englishNotes[card.section];
    const englishScore = english ? Math.max(0, ...[english.title, ...english.tags].map(term => {
      const clean = fold(term);
      return inputWords.includes(" " + clean + " ") ? Math.min(12, clean.split(" ").length * 3 + 1) : 0;
    })) : 0;
    const direct = (english && query.includes(norm(english.question))) || card.question && query.includes(norm(card.question));
    const exact = query.includes(norm(card.section)) || (english && query === norm(english.title));
    const matches = card.tags.map(norm).filter(tag => query.includes(tag));
    const lexical = matches.filter(t => !matches.some(other => other !== t && other.includes(t)))
      .reduce((s, tag) => s + (weakTags.has(tag) ? 0.5 : Math.min(tag.length, 5)), 0);
    const score = direct ? 1000 : exact ? 100 : lexical + englishScore + sceneScore(card.section, cues);
    const named = authors.some(id => id === card.philosopher) && query.length <= 10;
    return { card, score: named ? Math.max(2, score) : score };
  }).sort((a, b) => b.score - a.score);
}

export function rankConcepts<T extends Pick<Chunk, "section" | "tags" | "question" | "philosopher">>(cards: T[], input: string) {
  return scoreConcepts(cards, input).filter(hit => hit.score >= 2).map(hit => hit.card);
}
