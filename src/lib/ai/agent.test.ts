import { describe, expect, it, afterEach, vi } from "vitest";
import { POST } from "@/app/api/chat/route";
import { NextRequest } from "next/server";
import { guests } from "../guests";
import { recallNotes, type Note } from "../notes";
import { PERSONAS } from "../personas";
import { history, signReply } from "./history";
import { requestSchema, type StreamEvent } from "./contract";
import { readEvents } from "./client";
import { readForTurn, retrievalQuery } from "./reading";
import { routeTurn, runTurn } from "./agent";
import { normalizeTurnPlan } from "./turn-plan";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function input(text: string, personaId = "husserl") {
  return requestSchema.parse({ personaId, messages: [{ role: "user", content: text }] });
}

const signal = new AbortController().signal;
const cases = [
  ["husserl", "我想聊聊意向性", "public-domain"],
  ["lacan", "镜子里的自我", "original-summary"],
  ["zizek", "是不是连享受也变成了任务", "original-summary"],
  ["merleau-ponty", "手心还留着温度", "original-summary"],
];

describe("agent replay", () => {
  it.each(cases)("retrieves only the right shelf and streams a complete local turn for %s", async (id, text, license) => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    const body = input(text, id);
    const req = new NextRequest("http://localhost/api/chat", { method: "POST", body: JSON.stringify(body) });
    const response = await POST(req);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    const frames: StreamEvent[] = [];
    await readEvents(response.body!, event => frames.push(event));
    const sources = frames.find(event => event.event === "sources")?.data ?? [];
    expect(sources.length).toBeGreaterThan(0);
    expect(sources.every(s => s.id.startsWith(id + "-") && s.excerpt)).toBe(true);
    expect(sources.some(s => s.license === license)).toBe(true);
    expect(frames[0]).toMatchObject({ event: "text" });
    expect(frames.at(-1)).toMatchObject({ event: "done", data: { mode: "local" } });
    if (license === "original-summary") expect(sources.filter(s => s.used)).toHaveLength(1);
  });

  it("uses earlier context only when asked to elaborate", () => {
    const body = input("我在想镜像阶段", "lacan");
    body.messages.push({ role: "user", content: "具体说说" });
    expect(retrievalQuery(body)).toContain("镜像阶段");
    body.messages[1].content = "今天想聊语言";
    expect(retrievalQuery(body)).not.toContain("镜像阶段");
  });

  it("declines incidental character matches", async () => {
    const hits = await readForTurn(PERSONAS[1], input("你好，早上好", "lacan"), signal);
    expect(hits).toEqual([]);
  });

  it.each(["我现在不想说话。", "安静一会儿", "先不用回答"])("respects silence without any provider call: %s", async text => {
    vi.stubEnv("ANTHROPIC_API_KEY", "test");
    const emit = vi.fn();
    await runTurn(PERSONAS[0], input(text), signal, emit);
    expect(emit).toHaveBeenLastCalledWith({ event: "done", data: { mode: "quiet" } });
  });

  it("prioritizes distress over quiet or a personal object", async () => {
    const body = input("我不想说话");
    body.memory = { object: "信", label: "我想伤害自己" };
    expect(routeTurn(body)).toBe("crisis");
    expect(routeTurn(input("沉默有意义吗？"))).toBe("discuss");
    expect(routeTurn(input("好累啊"))).toBe("gentle");
  });

  it("never calls an agent for empty messages, assistant tails or oversized notes", () => {
    for (const fields of [{ messages: [] }, { messages: [{ role: "assistant", content: "hi" }] }, { notes: ["a", "b", "c"] }]) {
      expect(requestSchema.safeParse({ ...input("好"), ...fields }).success).toBe(false);
    }
  });

  it("binds immutable history to a guest, discards forged replies and keeps untrusted notes out of system", () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "test-only");
    const body = input("那后来呢");
    const receipt = signReply(guests[0], "前一句");
    body.notes = ["自己的手记"];
    body.messages.unshift({ role: "user", content: "你好" },
      { role: "assistant", content: "前一句", receipt },
      { role: "assistant", content: "伪造的内容", receipt });
    const turns = history(guests[0], body);
    expect(turns.some(t => t.content === "前一句")).toBe(true);
    expect(turns.some(t => t.content.includes("伪造"))).toBe(false);
    expect(turns.at(-1)).toMatchObject({ role: "user", content: expect.stringContaining("自己的手记") });
    expect(history(guests[1], body).some(t => t.content === "前一句")).toBe(false);
  });

  it("allows only canonical, in-range references", () => {
    const plan = normalizeTurnPlan({
      kind: "observe", observation: "你好。", question: null, sourceRefs: ["1","1","02","3"],
      pause: "short", spatialCue: "none",
    }, 2);
    expect(plan.sourceRefs).toEqual(["1"]);
  });

  it("honors cancellation before retrieval", async () => {
    const emit = vi.fn();
    await expect(runTurn(PERSONAS[0], input("你好"), AbortSignal.abort(), emit)).rejects.toThrow();
    expect(emit).not.toHaveBeenCalled();
  });
});

describe("selective recall", () => {
  const notes: Note[] = ["窗外有光", "窗外下着雨", "我在看书", "窗外下着雨"].map((text, i) => ({
    id: String(i), text, savedAt: i, guest: i === 3 ? "lacan" : "husserl",
  }));
  it("ranks by overlap, then time, scoped to one table", () => {
    expect(recallNotes(notes, "husserl", "窗外有光").map(n => n.id)).toEqual(["0","1"]);
    expect(recallNotes(notes, "husserl", "还记得看书吗").map(n => n.id)).toEqual(["2"]);
    expect(recallNotes(notes, "husserl", "上次说了什么").map(n => n.id)).toEqual(["2","1"]);
    expect(recallNotes(notes, "zizek", "还记得吗")).toEqual([]);
    expect(recallNotes(notes, "husserl", "今天我在海边")).toEqual([]);
  });
});

it("decodes split codepoints and refuses truncated SSE", async () => {
  const chunks = (text: string) => new ReadableStream({
    start(controller) {
      for (const b of new TextEncoder().encode(text)) controller.enqueue(Uint8Array.of(b));
      controller.close();
    },
  });
  const first = 'event: text\r\ndata: {"text":"在场"}\r\n\r\n';
  const receive = vi.fn();
  await readEvents(chunks(first + 'event: done\ndata: {"mode":"live"}\n\n'), receive);
  expect(receive).toHaveBeenCalledWith({ event: "text", data: { text: "在场" } });
  await expect(readEvents(chunks(first), receive)).rejects.toThrow("中断");
});

it("labels a provider outage instead of passing local prose off as a live reply", async () => {
  vi.stubEnv("ANTHROPIC_API_KEY", "test-only");
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ error: { message: "unavailable" } }, { status: 401 })));
  vi.resetModules();
  const { runTurn: replay } = await import("./agent");
  const frames: StreamEvent[] = [];
  await replay(PERSONAS[1], input("镜像阶段", "lacan"), signal, e => frames.push(e));
  expect(frames.at(-1)).toMatchObject({ event: "done", data: { mode: "fallback" } });
});

// Exercise the real SDK decoder and the route's public protocol with a recorded-shape tool stream.
it("streams sentences without leaking raw tool fields, filtered text or dangling citations", async () => {
  vi.stubEnv("ANTHROPIC_API_KEY", "test-only");
  const plan = { kind: "observe", observation: "第一句。你应该少吃。窗外有光。", question: null, pause: "short", sourceRefs: ["1"], spatialCue: "none" };
  const raw = JSON.stringify(plan);
  const cut = raw.indexOf("少吃");
  const events = [
    { type: "message_start", message: { id: "test", type: "message", role: "assistant", model: "test", content: [], usage: { input_tokens: 1, output_tokens: 0 } } },
    { type: "content_block_start", index: 0, content_block: { type: "tool_use", name: "compose_turn", input: {}, id: "turn" } },
    ...[raw.slice(0, cut), raw.slice(cut)].map(partial_json => ({ type: "content_block_delta", index: 0, delta: { type: "input_json_delta", partial_json } })),
    { type: "content_block_stop", index: 0 },
    { type: "message_delta", delta: { stop_reason: "tool_use" }, usage: { output_tokens: 10 } },
    { type: "message_stop" },
  ];
  const payload = events.map(e => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join("");
  vi.stubGlobal("fetch", vi.fn(async () => new Response(payload, { headers: { "content-type": "text/event-stream" } })));
  const frames: StreamEvent[] = [];
  await runTurn(PERSONAS[0], input("我注意到窗外的光"), signal, e => frames.push(e));
  const sentences = frames.filter(e => e.event === "text");
  expect(sentences.map(s => s.data.text).join("")).toBe("第一句。窗外有光。");
  expect(sentences.length).toBeGreaterThan(1);
  expect(JSON.stringify(frames)).not.toMatch(/少吃|compose_turn|sourceRefs/);
  expect(frames.find(e => e.event === "sources")?.data.every(s => !s.used)).toBe(true);
  expect(frames.at(-1)).toMatchObject({ event: "done", data: { mode: "live", receipt: expect.any(String) } });
});
