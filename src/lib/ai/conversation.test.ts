import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getPersona, PERSONAS } from "../personas";
import { buildSystem, turnStyle } from "../prompt";
import { guide } from "../works";
import { runTurn } from "./agent";
import { activeMessages, asksForSource } from "./context";
import { requestSchema, type StreamEvent, type TurnInput } from "./contract";
import { signReply, verifiedReadings, history } from "./history";
import { tableHistory } from "./perspective";
import * as reading from "./reading";

const signal = new AbortController().signal;
const scene = "我把一张没中奖的彩票夹在护照里，准备带它去冰岛。你怎么看？";
const user = (content: string) => ({ role: "user" as const, content });
const input = (personaId: string, ...texts: string[]) => requestSchema.parse({ personaId, messages: texts.map(user) });

beforeEach(() => {
  vi.stubEnv("CAFE_LLAMA_PORT", "18339");
  vi.stubEnv("CAFE_RANKER", "local");
  vi.stubEnv("CAFE_ENCODER", "off");
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

async function run(body: TurnInput) {
  const frames: StreamEvent[] = [];
  await runTurn(getPersona(body.personaId)!, body, signal, e => frames.push(e));
  return {
    text: frames.flatMap(f => f.event === "text" ? f.data.text : []).join(""),
    done: frames.find(f => f.event === "done")!.data,
    sources: frames.find(f => f.event === "sources")?.data ?? [],
  };
}

function reply(content: string) {
  const mock = vi.fn(async (_url: string, _init: RequestInit) => new Response(
    "data: " + JSON.stringify({ choices: [{ delta: { content } }] }) + "\n\ndata: [DONE]\n\n"));
  vi.stubGlobal("fetch", mock);
  return mock;
}

it.each(PERSONAS)("lets $short answer without any reading, even in a call", async guest => {
  const mock = reply("这张彩票也有了自己的目的地。[1]");
  const body = { ...input(guest.id, scene), voice: true };
  const { text, done, sources } = await run(body);
  expect(done.mode).toBe("live");
  expect(sources).toEqual([]);
  expect(text).toBe("这张彩票也有了自己的目的地。");
  const system = JSON.parse(String(mock.mock.calls[0][1].body)).messages[0].content;
  expect(system).toContain(guest.short);
  expect(system).toContain("自由交谈");
  expect(buildSystem(guest, [], false, { ...body, language: "en" })).toContain(guest.latin);
  body.messages.push({ role: "assistant", content: text, receipt: done.receipt }, user("你说的这句是原话吗？"));
  const check = await run(body);
  expect(check.text).toContain("解读");
  expect(check.sources).toEqual([]);
  expect(mock).toHaveBeenCalledTimes(1);
});

it("uses a verified account for interpretation in the shipped desktop demo", async () => {
  vi.stubEnv("CAFE_SUPERVISED", "1");
  const generated = "这次回答由模型流里的任意文字组成。";
  const model = reply(generated);
  const result = await run(input("lacan", scene, "那你呢？"));
  expect(model).toHaveBeenCalledOnce();
  expect(result.done.mode).toBe("live");
  const request = JSON.parse(String(model.mock.calls[0][1].body));
  expect(request.messages.at(-1).content).toContain(scene);
  expect(JSON.stringify(request.messages)).not.toMatch(/只输出字母|A or B|A\\. .*B\\./);
  expect(result.text).toEqual(generated);
});

it("continues with a real provider when retrieval fails, but respects aborts", async () => {
  const mock = reply("这个名字我喜欢。");
  vi.spyOn(reading, "selectReadings").mockRejectedValueOnce(new Error("missing index"));
  const turn = input("lacan", "你喜欢这个名字吗？");
  expect((await run(turn)).done).toMatchObject({ mode: "live", ranking: "unavailable" });
  await expect(runTurn(getPersona("lacan")!, turn, AbortSignal.abort(), vi.fn())).rejects.toThrow();
  expect(mock).toHaveBeenCalledTimes(1);
});

it("uses signed readings across languages without another search and rejects altered replies", async () => {
  const guest = getPersona("lacan")!;
  const ref = guide("镜像阶段")!.id;
  const body = input("lacan", "一面镜子");
  const receipt = signReply(guest, "这是我的理解。", [ref]);
  const previous = { role: "assistant" as const, content: "这是我的理解。", receipt };
  body.messages.push(previous, user("Which book is that from?"));
  body.language = "en";
  const search = vi.spyOn(reading, "selectReadings");
  const result = await run(body);
  expect(result.text).toContain("The Mirror Stage");
  expect(result.text).toContain("Based on");
  expect(result.sources[0]).toMatchObject({ id: ref, used: true });
  const mock = reply("The image allows the child to see a whole.[1]");
  body.messages[2] = user("Could you explain that point and cite your source?");
  const mixed = await run(body);
  expect(mixed.done.mode).toBe("live");
  expect(mixed.sources[0].id).toBe(ref);
  expect(String(mock.mock.calls[0][1].body)).toContain("The Mirror Stage");
  body.messages[2] = user("Which book is that from?");
  expect(verifiedReadings(getPersona("all")!, previous)).toBeUndefined();
  previous.content = "被换过的一句话";
  expect((await run(body)).sources).toEqual([]);
  expect(search).not.toHaveBeenCalled();
});

it("keeps the original situation and new facts when a speaker corrects the interpretation", async () => {
  const guest = getPersona("beauvoir")!;
  const body = input(guest.id, scene);
  const content = "我猜这件事让你想起一个没实现的愿望。";
  body.messages.push({ role: "assistant", content, receipt: signReply(guest, content) }, user("其实是我姐姐的彩票。"));
  expect(history(guest, body)).toEqual([user(scene), user("其实是我姐姐的彩票。")]);
});

it("keeps each author's location on comparisons, without promoting a recommended book to a citation", async () => {
  const topics = ["拉康的镜像阶段", "波伏瓦的作为他者", "梅洛-庞蒂的身体图式与习惯", "齐泽克的享受的命令"];
  for (const [i, a] of topics.entries()) for (const b of topics.slice(i + 1)) {
    const body = input("all", a + "和" + b + "有什么区别？");
    const docs = await reading.readForTurn(getPersona("all")!, body, signal, true);
    expect(new Set(docs.filter(d => d.meta.license === "reading-guide").map(d => d.philosopher)).size).toBe(2);
  }
  reply("前者关心认同，后者关心他者。[1]");
  const body = input("lacan", topics[0] + "和" + topics[1] + "有什么区别？");
  const result = await run(body);
  expect(result.sources.filter(s => s.used)).toHaveLength(1);
  body.messages.push({ role: "assistant", content: result.text, receipt: result.done.receipt }, user("这两个说法各出自哪本书？"));
  const follow = await run(body);
  expect(follow.text).toMatch(/延伸阅读.*第二性/);
  expect(follow.text).toMatch(/延伸阅读.*镜像阶段/);
});

it("can trace an offline reading without replaying it as model speech", async () => {
  vi.stubEnv("CAFE_LLAMA_PORT", "");
  vi.stubEnv("ANTHROPIC_API_KEY", "");
  const body = input("beauvoir", "作为他者");
  const result = await run(body);
  body.messages.push({ role: "assistant", content: result.text, receipt: result.done.receipt }, user("哪本书？"));
  expect((await run(body)).text).toContain("第二性");
  expect(history(getPersona("beauvoir")!, body).every(m => m.role === "user")).toBe(true);
});

it("prioritises the requested answer over a habitual interpretive move", async () => {
  const guest = getPersona("lacan")!;
  const body = input("lacan", "我的仙人掌叫礼拜六。它冒出新芽了，你会给新芽起什么名字？");
  const mock = reply("我叫它明天。");
  const { done } = await run(body);
  expect(done.mode).toBe("live");
  const messages = JSON.parse(String(mock.mock.calls[0][1].body)).messages;
  expect(messages[0].content).toContain("第一句就给出");
  expect(messages[1].content).not.toContain("代词或动词");
  expect(turnStyle(guest, input("lacan", "What should I call the new sprout?")).naming).toBe(true);
  expect(turnStyle(guest, input("lacan", "其实我经常这么想。")).revision).toBe(false);
});

it("lets the model explain and cite in the same turn", async () => {
  expect(asksForSource("这句话有什么出处，可以解释一下吗？")).toBe(false);
  const mock = reply("认同来自外部形象。[1]");
  const body = input("lacan", "镜像阶段有什么出处，能举例解释吗？");
  expect((await run(body)).done.mode).toBe("live");
  expect(mock).toHaveBeenCalledTimes(1);
});

it("relays a scene on explicit seat changes and keeps other replies, notes and new topics separate", async () => {
  const coffee = "她搬走两个月了，我还是顺手倒两杯咖啡。";
  const lines = [
    { ...user(coffee), view: "beauvoir" as const },
    { role: "assistant" as const, view: "beauvoir" as const, content: "另一席的判断", mode: "live" },
  ];
  const q = "What would Merleau-Ponty say?";
  const prior = tableHistory(lines, "merleau-ponty", q);
  expect(prior).toEqual([user(coffee)]);
  const body = input("all", coffee, q);
  expect(history(getPersona("all")!, body)[0].content).toBe(coffee);
  expect(reading.retrievalQuery(body)).toContain("两杯咖啡");
  expect((await reading.readForTurn(getPersona("all")!, body, signal, true))[0].philosopher).toBe("merleau-ponty");
  expect(activeMessages(input("all", coffee, "那波伏瓦会怎么看？").messages)).toHaveLength(2);
  expect(activeMessages(input("all", coffee, "那拉康怎么讲镜像阶段？").messages)).toHaveLength(1);
  expect(tableHistory(lines, "lacan", "换个话题。")).toEqual([]);
  expect(tableHistory(lines, "lacan", "你还记得我说过什么吗？")).toEqual([]);
  for (const mode of ["memory", "crisis", "quiet"]) {
    expect(tableHistory([lines[0], { ...lines[1], mode }], "lacan", "那你呢？")).toEqual([]);
  }
});

it("lets the speaker revisit a relationship without repeating the model's old guess", async () => {
  const req = input("husserl","姐姐寄给我两份相同的礼物。");
  const claim = "她在秘密准备一场比赛。";
  req.messages.push({role:"assistant", content:claim, receipt:signReply(getPersona("husserl")!,claim)},
    user("其实她用了两个不同的收件人名字。这个差别说明什么？"));
  const model = reply("这两个名字指向同一个人吗？");
  vi.spyOn(reading,"selectReadings").mockResolvedValueOnce({sources:[],ranking:"local",encoded:false});
  expect((await run(req)).done.mode).toBe("live");
  const payload = JSON.parse(String(model.mock.calls[0][1].body));
  expect(payload.messages.at(-1).content).toContain("礼物");
  expect(payload.messages.at(-1).content).toContain("收件人");
  expect(JSON.stringify(payload)).not.toContain(claim);
});

it("never labels an entirely filtered answer as generated dialogue", async () => {
  reply("你真棒！");
  const result = await run(input("lacan","今天下雨。"));
  expect(result.done.mode).toBe("fallback");
  expect(result.done.provider).toBeUndefined();
  expect(result.text).not.toContain("你真棒");
});
