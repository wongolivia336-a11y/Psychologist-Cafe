import { describe, it, expect, afterEach, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST as lookup } from "@/app/api/library/route";
import { POST as chat } from "@/app/api/chat/route";
import { getCatalogue } from "./rag/catalogue";
import { loadIndex } from "./rag/retrieve";
import { getPersona } from "./personas";
import { catalogue, drawQuestion, rankConcepts } from "./library";
import { requestSchema, type StreamEvent } from "./ai/contract";
import { runTurn } from "./ai/agent";
import { readEvents } from "./ai/client";
import { readForTurn } from "./ai/reading";
import { history } from "./ai/history";
import { openingContext } from "./prompt";
import { guests } from "./guests";
import { _setStore } from "./ratelimit";

const { cards } = await getCatalogue();
const reader = getPersona("all")!;

afterEach(() => {
  _setStore(null);
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function question(content: string) {
  return requestSchema.parse({ messages: [{ role: "user", content }] });
}

describe("library", () => {
  it("starts with the user's message without a persona, greeting or fabricated dialogue", () => {
    const input = question("今天散步的时候想到了一件事");
    expect(input.personaId).toBe("all");
    expect(history(reader, input)).toEqual(input.messages);
  });
  it("only shares the current seat’s printed opener with the first model turn", () => {
    const guest = getPersona("beauvoir")!;
    const input = { ...question("我想搬走"), showOpening: true, personaId: guest.id };
    expect(history(guest, input)).toEqual(input.messages);
    expect(openingContext(guest, input)).toContain("如果不用解释，你会怎么选？");
    expect(openingContext(guest, { ...input, showOpening: false })).toBe("");
    input.messages.push({role: "user", content: "谈谈自由"});
    expect(openingContext(guest, input)).toBe("");
  });
  it("can sample across all authors or from a chosen one without repeating the draft", () => {
    expect(cards.length).toBeGreaterThanOrEqual(24);
    expect(new Set(cards.map(card => card.question)).size).toBe(cards.length);
    for (const guest of guests) {
      const first = drawQuestion(cards, guest.id, "");
      const second = drawQuestion(cards, guest.id, first!);
      expect(second).not.toEqual(first);
      expect(cards.find(c => c.question === second)?.philosopher).toEqual(guest.id);
    }
  });
  it.each(cards)("retrieves and explains $section, then gives a different example", async card => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    const input = question(card.question);
    const frames: StreamEvent[] = [];
    const replay = async () => {
      frames.length = 0;
      await runTurn(reader, input, AbortSignal.timeout(4000), e => frames.push(e), { localOnly: true });
      expect(frames.find(f => f.event === "sources")?.data[0]).toMatchObject({ id: card.id, used: true });
      return frames.filter(f => f.event === "text").map(f => f.data.text).join("");
    };
    const [first, example] = card.text.split(/\n\s*\n/);
    expect(await replay()).toBe(first);
    input.messages.push({ role: "assistant", content: first }, { role: "user", content: "举个例子" });
    expect(await replay()).toBe(example);
  });
  it.each([
    ["看到自己在照片里的样子很陌生", "镜像阶段"],
    ["每到周末我就觉得休息起来很内疚", "享受的命令"],
    ["为什么我总在乎别人怎么看我", "大他者"],
    ["指尖居然记得每个密码", "身体图式与习惯"],
    ["想了解胡塞尔的悬置", "悬置"],
    ["时间究竟是什么", "内时间意识"],
  ])("matches free input %s", (text, expected) => {
    expect(rankConcepts(cards, text)[0]?.section).toBe(expected);
  });
  it.each([
    "早上我又泡了两杯咖啡",
    "一个人住以后做饭总做两人份",
    "分开三个月了，我端上桌的还是两副碗筷",
    "This morning, I made coffee for two again.",
  ])("retrieves a changed routine from spoken input %s", async text => {
    const section = "习惯身体与当下身体";
    expect(rankConcepts(cards, text)[0]?.section).toBe(section);
    const input = { ...question(text), voice: true };
    const read = () => readForTurn(reader, input, AbortSignal.timeout(5000), true);
    expect((await read())[0]?.section).toBe(section);
    input.messages.push({ role: "user", content: "还有别的例子吗" });
    expect((await read())[0]?.section).toBe(section);
  });
  it("does not infer a changed routine from a pair of drinks", () => {
    expect(rankConcepts(cards, "两杯去咖啡因的咖啡")[0]?.section).toBe("去咖啡因的咖啡");
    expect(rankConcepts(cards, "两份沙拉").some(c => c.section === "习惯身体与当下身体")).toBe(false);
  });
  it("switches topics instead of following a stale suggestion", async () => {
    const input = question(cards.find(c => c.section === "意向性")!.question);
    input.messages.push({ role: "user", content: "具体说说" }, { role: "user", content: "那镜像阶段呢？" });
    const results = await readForTurn(reader, input, AbortSignal.timeout(5000), true);
    expect(results[0]?.section).toBe("镜像阶段");
    expect(results.some(c => c.section === "意向性")).toBe(false);
  });
  it("never publishes private texts or internal vectors", async () => {
    const sample = (await loadIndex()).chunks[0];
    expect(catalogue([{ ...sample, meta: { ...sample.meta, license: "licensed-private" } }])).toEqual([]);
    expect(catalogue([sample])[0]).not.toHaveProperty("tf");
    expect(catalogue([sample])[0]).not.toHaveProperty("vec");
  });
  it("searches originals without contacting any provider", async () => {
    vi.stubGlobal("fetch", vi.fn());
    const query = (q: string) => lookup(new Request("http://localhost/api/library", {
      method: "POST", body: JSON.stringify({query:q}),
    }));
    const results = await (await query("意向")).json();
    expect(results.length).toBeGreaterThan(0);
    expect(results[0].license).toBe("public-domain");
    expect(new Set(results.map((r: { section: string }) => r.section)).size).toBe(results.length);
    expect((await query("")).status).toBe(400);
    expect((await query("a".repeat(161))).status).toBe(400);
    expect(fetch).not.toHaveBeenCalled();
  });
  it("continues with local results when the paid budget runs out", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "test");
    vi.stubGlobal("fetch", vi.fn());
    _setStore({ async incr() { return 999999; } });
    const res = await chat(new NextRequest("http://localhost/api/chat", {
      method: "POST", body: JSON.stringify(question("镜像阶段")),
    }));
    const events: StreamEvent[] = [];
    await readEvents(res.body!, event => events.push(event));
    expect(events.find(f => f.event === "sources")?.data[0].section).toBe("镜像阶段");
    expect(events.at(-1)).toMatchObject({event: "done", data: {mode: "local"}});
    expect(fetch).not.toHaveBeenCalled();
  });
});
