import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as library } from "@/app/api/library/route";
import { englishNotes } from "../english-notes";
import { guide, workTopics } from "../works";
import { getPersona, PERSONAS } from "../personas";
import { getCatalogue } from "../rag/catalogue";
import { recallNotes, rememberRequest, type Note } from "../notes";
import { rankConcepts } from "../library";
import { lens } from "./style";
import { runTurn } from "./agent";
import { requestSchema, type Source, type StreamEvent } from "./contract";
import { memoryLookup, activeMessages, asksForSource } from "./context";
import { readForTurn, retrievalQuery } from "./reading";

const input = (personaId: string, ...questions: string[]) => requestSchema.parse({
  personaId, language: "en", messages: questions.map(content => ({ role: "user", content })),
});
const signal = new AbortController().signal;

beforeEach(() => {
  vi.stubEnv("CAFE_RANKER", "local");
  vi.stubEnv("CAFE_ENCODER", "off");
});
afterEach(() => vi.unstubAllEnvs());

describe("one catalogue, two reading languages", () => {
  it.each([["犬儒与意识形态", 56], ["崇高客体", 126]] as const)(
    "opens the PDF at the relevant chapter for %s in both languages",
    (section, page) => {
      for (const english of [false, true]) {
        const source = new URL(guide(section, english)!.meta.sourcePage!);
        expect(source.pathname).toMatch(/zizek_sublimeobject\.pdf$/);
        expect(source.hash).toBe("#page=" + page);
      }
    },
  );
  it("keeps every question and its two scenes on the same card", async () => {
    const { cards } = await getCatalogue();
    expect(Object.keys(englishNotes)).toHaveLength(cards.length);
    for (const card of cards) {
      const en = englishNotes[card.section];
      expect(rankConcepts(cards, en.question)[0]?.id, en.question).toEqual(card.id);
      expect(rankConcepts(cards, en.title)[0]?.id, en.title).toEqual(card.id);
      const paragraphs = en.text.split(/\n\s*\n/);
      expect(new Set(paragraphs).size).toBe(3);
      expect(en.text).not.toMatch(/\p{Script=Han}/u);
      if (card.philosopher === "husserl") continue;
      const zh = guide(card.section)!;
      const work = guide(card.section, true)!;
      expect(work.philosopher).toEqual(card.philosopher);
      expect(work.id).toEqual(zh.id);
      expect(work.section).not.toEqual(zh.section);
      expect(work.meta.license).toEqual("reading-guide");
      expect(work.meta.sourcePage).toMatch(/^https:\/\//);
      expect(work.meta.quote).toEqual(zh.meta.quote);
      expect(work.text).not.toContain(work.meta.quote ?? "\0");
    }
    expect(new Set(workTopics.map(s => guide(s)!.meta.sourceId)).size).toBe(13);
  });
  it.each([
    ["beauvoir", "I’m the only woman on this team. Am I supposed to represent all women?", "作为他者"],
    ["beauvoir", "My dad retired last month. Everyone says he's too old for a new project.", "老年与未来"],
    ["lacan", "I finally got that promotion and somehow lost interest.", "欲望的原因"],
    ["lacan", "Why do I smile at my reflection on the way to work?", "镜像阶段"],
    ["merleau-ponty", "Since she left, I still make coffee for two every morning.", "习惯身体与当下身体"],
    ["merleau-ponty", "I can’t recall my password but my fingers can.", "身体图式与习惯"],
    ["zizek", "I feel guilty every weekend if I haven't done anything productive.", "享受的命令"],
    ["zizek", "Does a laugh track get to laugh for me?", "电影里的幻想"],
    ["husserl", "The music stopped, yet I could still hear the last note.", "内时间意识"],
  ])("keeps the thread with %s for %s", async (id, question, section) => {
    const turn = input(id, question, "换个例子", "Could you give me another example?");
    expect(retrievalQuery(turn)).toBe(question);
    const hits = await readForTurn(getPersona(id)!, turn, signal, true);
    expect(hits[0]?.section).toBe(englishNotes[section].title);
    expect(hits.every(hit => hit.philosopher === id)).toBe(true);
    const work = guide(section);
    if (work) expect(hits.some(hit => hit.id === work.id)).toBe(true);
  });
  it.each([
    ["The Second Sex", "sex"], ["焦虑", "anxiety"], ["Anxiety", "anxiety"], ["The mirror stage", "mirror"],
    ["Merleau-Ponty", "perception"], ["Žižek", "may"], ["Zizek decaf", "coffee"],
    ["the object lies behind desire", "anxiety"],
  ])("locates %s without an LLM", async (query, book) => {
    const res = await library(new Request("http://localhost/api/library", {
      method: "POST", body: JSON.stringify({ language: "en", query }),
    }));
    const hits: Source[] = await res.json();
    expect(hits[0]?.id).toContain("-work-" + book + "-");
    expect(hits[0]?.lang).toBe("en");
    expect(hits[0]?.excerpt).not.toMatch(/\p{Script=Han}/u);
  });
  it("opens the German shelf from both author buttons", async () => {
    for (const query of ["胡塞尔", "Husserl"]) {
      const response = await library(new Request("http://localhost/api/library", {
        method: "POST", body: JSON.stringify({ query }),
      }));
      const hits: Source[] = await response.json();
      expect(hits.length).toBeGreaterThan(0);
      expect(hits.every(s => s.license === "public-domain")).toBe(true);
    }
  });
  it("returns a verified English source for a Chinese turn without sending a prompt", async () => {
    vi.stubEnv("CAFE_LLAMA_PORT", "18339");
    const frames: StreamEvent[] = [];
    await runTurn(getPersona("lacan")!, input("lacan", "镜像阶段", "Which book is that from?"), signal, e => frames.push(e));
    expect(frames[0]).toMatchObject({ event: "text", data: { text: expect.stringContaining("The Mirror Stage") } });
    expect(frames.at(-1)).toMatchObject({ event: "done", data: { mode: "local" } });
  });
  it("distinguishes five perspectives in each language", () => {
    for (const en of [false, true]) expect(new Set(PERSONAS.map(p => lens(p, en))).size).toBe(5);
  });
});

describe("notes and context", () => {
  const saved: Note[] = [{ guest: "beauvoir", id: "a", text: "我在书店上周四的晚班。", savedAt: 1 }];
  it("only saves imperatives and matches a concrete topic across languages", () => {
    expect(rememberRequest("Please remember that I work at the bookstore.")).toEqual("I work at the bookstore.");
    expect(rememberRequest("Do you remember the bookstore?")).toBeUndefined();
    expect(recallNotes(saved, "beauvoir", "What about that bookstore?")).toEqual(saved);
    expect(recallNotes(saved, "beauvoir", "Correction, the bookstore shift is on Tuesday.")).toEqual([]);
    expect(recallNotes(saved, "lacan", "What about that bookstore?")).toEqual([]);
    expect(recallNotes(saved, "beauvoir", "Don't use the bookstore story.")).toEqual([]);
    expect(recallNotes(saved, "beauvoir", "It was raining today.")).toEqual([]);
  });
  it("recognises a situation across languages while keeping unrelated details out", () => {
    const note = { ...saved[0], text: "周末一休息就很自责。" };
    expect(recallNotes([note], "beauvoir", "I feel guilty doing nothing on Sundays.")).toEqual([note]);
    expect(recallNotes([note], "beauvoir", "I had a good weekend.")).toEqual([]);
    expect(asksForSource("Where can I find that?")).toBe(true);
    expect(asksForSource("Where can I go after graduation?")).toBe(false);
    expect(memoryLookup("beauvoir", input("beauvoir", "What did I do wrong?"))).toBeUndefined();
  });
  it("uses the latest correction, retaining the original notebook entry on request", () => {
    const request = input("beauvoir", "My evening bookstore shift in Paris is Thursday.", "Actually the bookstore shift moved to Tuesday.", "What did I say about my evening bookstore shift in Paris?");
    request.notes = [saved[0].text];
    expect(memoryLookup("beauvoir", request)).toContain("Tuesday");
    request.messages.at(-1)!.content = "What's in my notes?";
    expect(memoryLookup("beauvoir", request)).toContain("周四");
    request.messages.push({ role: "user", content: "New topic. Tell me about freedom." });
    expect(activeMessages(request.messages)).toHaveLength(1);
  });
});
