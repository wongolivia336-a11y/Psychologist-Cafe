import { afterEach, expect, it, vi } from "vitest";
import { PERSONAS } from "../personas";
import { buildSystem, turnStyle } from "../prompt";
import { history, signReply } from "./history";
import { requestSchema } from "./contract";
import { conversationalMove } from "./style";
import { retrievalQuery } from "./reading";

const guest = PERSONAS[1];
function topic(question: string) {
  return requestSchema.parse({ personaId: guest.id, messages: [
    { role: "user", content: "我又打开了那个页面。" },
    { role: "assistant", content: "是习惯吗？", receipt: signReply(guest, "是习惯吗？") },
    { role: "user", content: question },
  ] });
}
afterEach(() => vi.unstubAllEnvs());

it.each([
  ["那一刻我听见门外的脚步声。", "observe"],
  ["这个解释我不同意。你为什么这样说？", "object"],
  ["可我是在等快递。", "object"],
  ["还是刚才的事，换个问法呢？", "reframe"],
  ["怎么理解这个概念？", "teach"],
  ["换个例子", "teach"],
  ["Another one", "teach"],
  ["改写这个问题", "reframe"],
  ["Would that change your answer?", "object"],
  ["Can we reframe that?", "reframe"],
  ["Explain this in plain words.", "teach"],
] as const)("responds to the function of the turn · %s", (text, move) => {
  const input = topic(text);
  expect(turnStyle(guest, input).move).toBe(move);
  for (const en of [true, false]) {
    const moves = PERSONAS.map(p => conversationalMove(p, en, move));
    expect(new Set(moves).size).toBe(5);
    const system = buildSystem(guest, [], false, { ...input, language: en ? "en" : "zh" });
    const effective = move === "observe" ? "develop" : move;
    expect(system).toContain(conversationalMove(guest, en, effective));
    if (effective === "develop") expect(system).not.toContain(conversationalMove(guest, en, "observe"));
    expect(system).not.toMatch(/https?:\/\//);
  }
});

it("keeps the contested claim for a challenge and drops it when facts replace a guess", () => {
  vi.stubEnv("CAFE_LLAMA_PORT", "18421");
  const hasClaim = (q: string) => history(guest, topic(q)).some(m => m.role === "assistant");
  expect(hasClaim("我不同意。")).toBe(true);
  expect(hasClaim("可我是在等一封信。")).toBe(false);
  expect(hasClaim("But I was waiting for a parcel.")).toBe(false);
  expect(hasClaim("换个话题，我想读诗。")).toBe(false);
});

it("keeps a concrete request distinct from an invitation to interpret", () => {
  expect(turnStyle(guest, topic("请帮我写一张请假条。")).move).toBeUndefined();
  expect(turnStyle(guest, topic("比较这两位的分歧")).move).toBeUndefined();
  expect(turnStyle(guest, topic("更正，周三。")).move).toBeUndefined();
  expect(turnStyle(guest, topic("Actually, the ticket is hers. Does that change your reading?")).revision).toBe(true);
});

it.each([
  ["这在哲学里叫什么？", "teach"],
  ["这对应哪个概念？", "teach"],
  ["What's the concept behind that?", "teach"],
  ["Is there a name for this?", "teach"],
  ["换个问法呢？", "reframe"],
  ["Can we reframe that?", "reframe"],
] as const)("carries the scene into a short follow-up · %s", (q, move) => {
  const input = topic(q);
  expect(retrievalQuery(input)).toBe(input.messages[0].content);
  expect(turnStyle(guest, input).move).toBe(move);
});

it("leaves an independent concept or a new subject alone", () => {
  for (const question of ["什么是他者？", "换个话题，时间在哲学里叫什么？", "What's the concept behind alienation?"]) {
    expect(retrievalQuery(topic(question))).toBe(question);
  }
});
