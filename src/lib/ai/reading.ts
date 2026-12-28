import { guide, workTopics } from "../works";
import { englishNotes } from "../english-notes";
import { guestById } from "../guests";
import { retrieve, loadIndex } from "../rag/retrieve";
import { mentionedAuthors, scoreConcepts } from "../library";
import { parseLabel } from "../rag/sections";
import { ZH_TO_DE } from "../rag/expand";
import { tokenize } from "../rag/tokenize";
import { semanticScores } from "../rag/encoder";
import { rerank, jevConfig } from "./jev";
import type { Chunk, Retrieved } from "../rag/types";
import type { Persona } from "../personas";
import type { TurnInput, Source } from "./contract";

import { asksPerspective, sceneTurns, sharedAccount } from "./perspective";
import { activeMessages, asksForSource, isFollowUp } from "./context";

export function retrievalQuery(input: TurnInput) {
  const user = activeMessages(input.messages).filter(m => m.role === "user");
  const current = user.at(-1)!.content;
  const prior = isFollowUp(current) ? sceneTurns(user.slice(0, -1)) : [];
  // "Same story, explain X" is a new reading request. Retain its subject
  // even when the author isn't named, and keep stale instructions out.
  const follow = asksPerspective(current) && (mentionedAuthors(current).length || asksForOriginals(current)
    || /[《》]|概念|区别|解释|比较|\b(?:explain|compare|distinguish|difference)\b/i.test(current));
  const first = prior.length ? sharedAccount(prior[0].content) : "";
  const topic = prior.length ? [
    first.length > 420 ? first.slice(0, 240) + " " + first.slice(-180) : first,
    prior.length > 1 && sharedAccount(prior.at(-1)!.content).slice(-180),
    follow && current.slice(-420),
  ].filter(Boolean).join(" ") : current.slice(-420);
  // Objects should inform a reference to them, never steer the next independent subject.
  const situated = /桌上|这个|这张|这件|物件|颜色|照片|this (?:object|photo)|on the table|colou?r/i.test(current);
  return [topic, situated && input.memory?.object, situated && input.dish?.colors.join(" ")]
    .filter(Boolean).join(" ");
}

const substantive = (text: string) => [...new Set(tokenize(text)
  .filter(t => t.length >= 2 && !/^[的我你他她在了是有一就那这怎什也还]|[的吗了是]$/.test(t)))];

function distinctSections(hits: Retrieved[]) {
  const seen = new Set<string>();
  return hits.filter(h => {
    const key = h.meta.sourceId + "/" + h.section;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// Subject headings from the two volumes of Logische Untersuchungen narrow a lexical
// tie. Keep the best global hit as well when a question crosses investigations.
const headings: [string, RegExp][] = [
  ["VI. Untersuchung", /范畴|充实|代现|明见|感性直观|知觉判断|客体化|fulfil(?:l)?ment/i],
  ["Prolegomena", /逻辑(?!研究)|规律|psychologism|规范科学|相对主义|心理主义|矛盾律|思维经济/],
  ["V. Untersuchung", /意向|行为|意识|表象|质料|质性|内知觉/],
  ["IV. Untersuchung", /语法|悖谬|无意义|不成句|荒谬|独立含义/],
  ["III. Untersuchung", /整体|部分|依赖|奠基/],
  ["II. Untersuchung", /一般|抽象|普遍|种属/],
  ["I. Untersuchung", /表达|含义|所指|记号|符号|词的意义|说话的人|意义|自言自语/],
];

function asksForOriginals(query: string) {
  const text = query.replaceAll("意识形态", "").replaceAll("无意识", "");
  return /胡塞尔|逻辑研究|原文|原著|§|[äöüß]|ung\b|husserl|logical investigations|psychologism|intentionality|\b(?:evidence|meaning|intuition|expression)\b/i.test(text)
    || Object.keys(ZH_TO_DE).some(term => term.length > 1 && text.includes(term));
}

export function workSearch(query: string, en: boolean, scope?: string[]) {
  const authors = mentionedAuthors(query);
  const normalize = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  const term = normalize(query);
  return workTopics.flatMap(section => {
    const hit = guide(section, en)!;
    if (scope?.length && !scope.includes(hit.philosopher)) return [];
    if (authors.length && !authors.some(id => id === hit.philosopher)) return [];
    const shortTitle = hit.meta.sourceId === "anxiety" && /^(焦虑|anxiety)$/.test(term);
    const named = shortTitle || hit.tags.slice(2).some(t => {
      // A common modal phrase only identifies Žižek’s essay in a title context.
      if (hit.meta.sourceId === "may" && term !== normalize(t) && !authors.length && !/[《》!！]|essay|article|文章/i.test(query)) return false;
      return term.includes(normalize(t));
    });
    const topic = hit.tags.slice(0, 2).some(t => term.includes(normalize(t)));
    const quote = term.length >= 6 && hit.meta.quote && normalize(hit.meta.quote).includes(term);
    const score = (named ? 10 : 0) + (quote ? 8 : 0) + (topic ? 4 : 0) + (authors.length ? 1 : 0);
    return score ? [{ ...hit, score }] : [];
  }).sort((a, b) => b.score - a.score);
}

function localize(hit: Retrieved, en: boolean): Retrieved {
  if (!en || hit.meta.license !== "original-summary") return hit;
  const entry = englishNotes[hit.section];
  const guest = guestById(hit.philosopher);
  if (!entry || !guest) return hit;
  return { ...hit, section: entry.title, text: entry.text, question: entry.question,
    meta: { ...hit.meta, title: "Reading notes", author: guest.latin, lang: "en" } };
}

export async function prepareReadings(persona: Persona, input: TurnInput, signal: AbortSignal, lexicalOnly = false) {
  const query = retrievalQuery(input);
  const current = input.messages.at(-1)!.content;
  const named = mentionedAuthors(current);
  // The chosen seat speaks. A named author determines which shelf to look in,
  // including when a short follow-up inherits the subject of the question.
  const authors = named.length ? named : mentionedAuthors(query);
  const scope: string[] = authors.length ? authors : persona.corpus;
  const en = input.language === "en";
  const requested = workSearch(query, en, scope);
  const { chunks, concepts } = await loadIndex();
  const cards = chunks.filter(c => c.meta.license === "original-summary" && scope.includes(c.philosopher));
  const semantic = concepts && process.env.CAFE_ENCODER !== "off" && query.length >= 4
    ? semanticScores(query, concepts, signal).catch(error => {
      signal.throwIfAborted();
      console.warn("[reading] BGE unavailable", (error as Error).name);
      return undefined;
    }) : undefined;
  const [hits, similarities] = await Promise.all([
    retrieve(query, { philosophers: scope, topK: 48, candidates: 48, signal, lexicalOnly }),
    semantic,
  ]);
  signal.throwIfAborted();

  // Score editor notes separately. A common single character in a German OCR chunk or a
  // Chinese card is not evidence. Use text overlap to find scenes missing from the tags.
  // A book title can name the shelf without naming the subject being
  // discussed. Keep it in work search, but rank concepts by the actual ask.
  const subject = query.replace(/《[^》]+》/g, " ").trim();
  const focus = subject.length > 5 ? subject : query;
  const terms = substantive(focus);
  const scored: Retrieved[] = scoreConcepts(cards, focus).map<Retrieved>(({ card, score }) => {
    const { tf: _tf, vec: _vec, len: _len, ...rest } = card;
    const matches = terms.filter(t => rest.text.includes(t) || rest.question?.includes(t)).length;
    const vector = hits.findIndex(hit => hit.id === card.id && hit.via.includes("vector"));
    const similarity = similarities?.get(card.id) ?? 0;
    // Low BGE scores are common even for unrelated Chinese text. Only a close match
    // can introduce a new topic without any supporting words or scene evidence.
    const boost = Math.max(0, similarity - 0.54) * 20 + (vector >= 0 && vector < 4 ? 2.5 / (1 + vector) : 0);
    return { ...rest, score: score + Math.min(3, matches * 0.75) + boost,
      via: boost ? ["concept", "vector"] : ["concept"] };
  }).sort((a, b) => b.score - a.score);
  const matched = scored.filter(c => c.score >= 2);
  const top = matched[0];
  const comparing = /比较|区别|对比|不同之处|分别|异同|compare|difference|contrast|versus/i.test(query) || authors.length > 1;
  const second = comparing
    ? matched.find(h => h.id !== top?.id && (authors.length < 2 || h.philosopher !== top?.philosopher))
    : matched.find(h => h.id !== top?.id && h.score >= Math.max(4, top.score * 0.65));

  // Use additional passages only when the question actually calls for original sources.
  const scholarly = asksForOriginals(query);
  const originalHits = distinctSections(hits.filter(h => h.meta.license === "public-domain" && parseLabel(h.section)));
  const unit = headings.find(([, pattern]) => pattern.test(focus))?.[0];
  const within = unit ? originalHits.filter(h => parseLabel(h.section)?.unit === unit) : [];
  const originals = distinctSections([...within.slice(0, 1), ...originalHits]);
  const primary = scholarly && (!top || top.philosopher === "husserl" || !!unit || /胡塞尔|原著|原文/.test(query));
  const selections = [top, comparing && second, ...(primary ? originals : []), second].filter((h): h is Retrieved => !!h);
  const direct = requested.find(hit => hit.score >= 8);
  const linked = top && guide(top.section, en);
  const work = linked && (!direct || linked.meta.sourceId === direct.meta.sourceId) ? linked : direct;
  const asksWork = asksForSource(current) || /出处|哪[本篇]|哪一[章节篇本]|原著|原文|书里|哪里写|which (?:work|book|chapter)|source|passage|original text/i.test(current);
  const preferWork = work && (asksWork || (direct && (top?.score ?? 0) < 100));
  const order = preferWork ? [work, ...selections] : [...selections.slice(0, 2), work, ...selections.slice(2)];
  const pair = comparing && top && second && top.philosopher !== second.philosopher;
  // Follow each author's concept to its own reading location, before localisation.
  const works = pair ? [top, second].map(card => card.philosopher === "husserl"
    ? (scholarly ? originals[0] : undefined) : guide(card.section, en)) : [];
  const ranked = pair ? (asksWork ? [...works, top, second] : [top, second, ...works]) : order;
  const local = distinctSections(ranked.filter((s): s is Retrieved => !!s)).slice(0, pair ? 4 : 3).map(hit => localize(hit, en));

  // Share this same shortlist between the experiment and production. On an unfamiliar
  // paraphrase the small catalogue fits in one request, so Jev can recover an unseen tag.
  const candidates = distinctSections([
    ...local, ...(scholarly ? originals.slice(0, 7) : []), ...scored.slice(0, top || scholarly ? 5 : 24).map(hit => localize(hit, en)),
  ]);
  return { query, local, candidates, pair: !!pair, pinned: !!preferWork || (top?.score ?? 0) >= 100, encoded: !!similarities };
}

export type ReadingPlan = Awaited<ReturnType<typeof prepareReadings>>;
export type Ranking = "local" | "jev" | "unavailable";

export async function withJev(plan: ReadingPlan, signal: AbortSignal, timeout?: number) {
  const { ranked, ...metrics } = await rerank(plan.query, plan.candidates, signal, timeout);
  const relevant = ranked.filter(entry => entry.probability >= 0.5).map(entry => entry.hit);
  // Preserve an explicitly selected article, even if the model favours another.
  const sources = distinctSections(plan.pinned ? [plan.local[0], ...relevant] : relevant).slice(0, plan.pair ? 4 : 3);
  return { ...metrics, sources };
}

export function useJev() {
  return process.env.CAFE_RANKER === "jev" || (!process.env.CAFE_RANKER && !!process.env.TYPESAFE_API_KEY?.trim());
}

export async function selectReadings(persona: Persona, input: TurnInput, signal: AbortSignal, lexicalOnly = false) {
  const plan = await prepareReadings(persona, input, signal, lexicalOnly);
  if (!plan.pair && !lexicalOnly && useJev() && plan.candidates.length) {
    if (jevConfig()) {
      try {
        const { sources } = await withJev(plan, signal);
        return { sources, ranking: "jev" as const, encoded: plan.encoded };
      } catch (error) {
        signal.throwIfAborted();
        console.warn("[reading] Jev unavailable", error instanceof Error ? error.name : "error");
      }
    }
    return { sources: plan.local, ranking: "unavailable" as const, encoded: plan.encoded };
  }
  return { sources: plan.local, ranking: "local" as const, encoded: plan.encoded };
}

export async function readForTurn(persona: Persona, input: TurnInput, signal: AbortSignal, lexicalOnly = false) {
  return (await selectReadings(persona, input, signal, lexicalOnly)).sources;
}

// Resolve only authenticated IDs from this server's catalogue. The user-facing
// language may have changed between the original turn and a source request.
export async function resolveReadings(ids: string[], en: boolean) {
  if (!ids.length) return [];
  const { chunks } = await loadIndex();
  const guides = workTopics.map(topic => guide(topic, en)!);
  const resolved: Retrieved[] = [];
  for (const id of ids) {
    const work = guides.find(g => g.id === id);
    if (work) { resolved.push(work); continue; }
    const chunk = chunks.find(c => c.id === id);
    if (!chunk || chunk.meta.license === "licensed-private") continue;
    const { tf: _tf, vec: _vec, len: _len, ...rest } = chunk;
    resolved.push(localize({ ...rest, score: 1, via: [] }, en));
  }
  return resolved;
}

export function readings(chunks: Chunk[], refs: string[]): Source[] {
  return chunks.map(({ id, section, meta, text }, i) => ({
    id, section, title: meta.title, author: meta.author, license: meta.license,
    year: meta.year, translator: meta.translator, quote: meta.quote, lang: meta.lang,
    sourcePage: meta.sourcePage?.startsWith("https://") ? meta.sourcePage : undefined,
    excerpt: meta.license === "licensed-private" ? "" : text.slice(0, 480),
    used: refs.includes(String(i + 1)),
  }));
}
