import { afterEach, describe, expect, it, vi } from "vitest";
import { getPersona } from "../personas";
import { dialogueFrame } from "../prompt";
import { requestSchema, type ChatMessage } from "./contract";
import { composeChat } from "./chat-completions";
import { flashRecord, hasSupposition } from "./grounding";
import { history, signReply } from "./history";
import { prepareReadings } from "./reading";
import { tableHistory } from "./perspective";
import { conversationalMove, independentReading } from "./style";

const seat = getPersona("husserl")!;
const user = (content: string) => ({ role: "user" as const, content });
const reply = (content: string) => ({ role: "assistant" as const, content, receipt: signReply(seat, content) });
const input = (...messages: ChatMessage[]) => requestSchema.parse({personaId:seat.id, messages, language:"zh"});

describe("reading an account without adding to it", () => {
  const first = user("假如有人不再给合唱团伴奏，听众会察觉吗？");
  const claim = reply("你退出了乐团。");
  const amendment = user("更正，这只是假设。排练室还在装修。");
  const revised = reply("排练室的问题很重要。");

  it.each(["能否反驳一下自己的第一反应？", "Challenge your initial interpretation."])(
    "allows a retracted answer to be challenged only on explicit request · %s", q => {
      const story = [first, claim, amendment, revised];
      const turns = history(seat, input(...story, user(q)));
      expect(turns.filter(m => m.role === "assistant").map(m => m.content)).toEqual([claim.content]);
      expect(turns).toContainEqual(amendment);
      expect(history(seat, input(...story, user("继续"))).map(m => m.content)).not.toContain(claim.content);
      expect(history(seat, input(first, {...claim, content:"篡改"}, amendment, user(q)))
        .some(m => m.content === "篡改")).toBe(false);
    });

  it.each(["补充一点，周四的排练还没定。", "My neighbour lent me a piano."])(
    "drops generated details on fresh testimony · %s", detail => {
      const turns = flashRecord([first, claim], detail, false, "");
      expect(turns.map(m => m.role)).toEqual(["user"]);
      expect(turns[0].content).toContain(first.content);
      expect(turns[0].content).toContain(detail);
      expect(turns[0].content).not.toContain(claim.content);
    });

  it("preserves an entire long statement once, including a negation in its middle", () => {
    const account = user("有个细节。".repeat(26) + "推迟演出的并不是我。" + "说回那天。".repeat(26));
    const turns = flashRecord([account, claim, amendment], "你刚才为什么这么说？", false, "");
    expect(turns.map(m => m.role)).toEqual(["user","assistant","user"]);
    expect(turns.map(m => m.content).join("").split(account.content)).toHaveLength(2);
    expect(turns.at(-1)?.content).toContain(amendment.content);
    expect(turns.at(-1)?.content).not.toContain(claim.content);
  });

  it.each(["husserl", "merleau-ponty"] as const)("uses just the new seat's own approach · %s", id => {
    const guest = getPersona(id)!;
    const lines = [first,claim,amendment,revised].map(m => ({...m, view:"beauvoir" as const}));
    const q = "你怎么看？";
    const body = input(...tableHistory(lines,id,q),user(q));
    const instructions = dialogueFrame(guest,body,[],false);
    expect(instructions).toContain(independentReading(guest,false));
    expect(instructions).not.toContain(conversationalMove(guest,false,"develop"));
    expect(instructions).not.toContain(amendment.content);
    expect(history(guest,body)).toEqual([first,amendment,user(q)]);
  });
});

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

it.each([
  ["zh", "如果今年社区取消夜市，附近还会热闹吗？", "保留条件语气"],
  ["en", "What if the neighbourhood market moved indoors?", "conditional throughout"],
] as const)("keeps a hypothetical open in the actual Flash request · %s", async (language, question, hint) => {
  vi.stubEnv("CAFE_BACKEND", "deepseek");
  vi.stubEnv("DEEPSEEK_API_KEY", "unit-test");
  const outgoing: ChatMessage[][] = [];
  vi.stubGlobal("fetch", vi.fn(async (_: string, options: RequestInit) => {
    outgoing.push(JSON.parse(String(options.body)).messages);
    return new Response('data: {"choices":[{"delta":{"content":"OK"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n');
  }));
  for (const id of ["merleau-ponty", "husserl"] as const) {
    const guest = getPersona(id)!;
    const body = {...input(user(question)), personaId:id, language};
    await composeChat("deepseek",guest,body,[],false,new AbortController().signal,vi.fn());
    const [system, current] = outgoing.at(-1)!;
    const method = conversationalMove(guest,language === "en","observe");
    expect(system.content).not.toContain(question);
    expect(system.content).not.toContain(method);
    expect(current.content).toContain(question);
    expect(current.content).toContain(hint);
    expect(current.content).not.toContain(method);
    const frameAt = current.content.indexOf(language === "en" ? "conditional premise" : "条件推演");
    expect(frameAt).toBeGreaterThanOrEqual(0);
    expect(frameAt).toBeLessThan(current.content.indexOf(question));
    expect(flashRecord([user(question)],"继续",language === "en","")[0].content)
      .toContain(language === "en" ? "Contains a hypothetical" : "原话含假设");
  }
});

it("does not reclassify a stated reason as a hypothetical", () => {
  expect(hasSupposition("主要是上班远。")).toBe(false);
  expect(hasSupposition("要是改乘轮渡呢？")).toBe(true);
});

it("tests a concept against the speaker's account without importing an earlier illustration", async () => {
  vi.stubEnv("CAFE_BACKEND", "deepseek");
  vi.stubEnv("DEEPSEEK_API_KEY", "unit-test");
  vi.stubEnv("CAFE_ENCODER", "off");
  const guest = getPersona("merleau-ponty")!;
  const story = user("装修之后，我照旧走到窗边去找书。");
  const guess = "可能当时你碰倒了花瓶。";
  const current = user("还是刚才那件事。用《知觉现象学》里的习惯能解释到哪一步？");
  const body = requestSchema.parse({personaId:guest.id,language:"zh",messages:[
    story,{role:"assistant",content:guess,receipt:signReply(guest,guess)},current,
  ]});
  const signal = new AbortController().signal;
  const plan = await prepareReadings(guest, body, signal, true);
  expect(plan.local.length).toBeGreaterThan(0);
  expect(history(guest,body).some(m=>m.content===guess)).toBe(true);
  let sent:ChatMessage[]=[];
  vi.stubGlobal("fetch", vi.fn(async (_: string, options: RequestInit) => {
    sent=JSON.parse(String(options.body)).messages;
    return new Response('data: {"choices":[{"delta":{"content":"OK"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n');
  }));
  await composeChat("deepseek",guest,body,plan.local,false,signal,vi.fn());
  expect(sent.at(-1)?.content).toContain(story.content);
  expect(sent.at(-1)?.content).toContain("解释的限度");
  expect(JSON.stringify(sent)).not.toContain(guess);
});

describe("bare quantity revisions are applied only to the model's copy", () => {
  it.each([
    ["列车晚了十二分钟，我没赶上排练。", "更正一下，是二十五分钟。这会改变你的理解吗？", "十二分钟", "二十五分钟"],
    ["I paid 18 euros for the repair.", "Correction: 25 euros. Would this change your answer?", "18 euros", "25 euros"],
    ["我走了三公里，同行的人没来。", "更正，是八公里。", "三公里", "八公里"],
  ])("supersedes an unambiguous value · %s", (text,update,old,now) => {
    const prior = [user(text),user(update)];
    for (const turns of [
      flashRecord(prior.slice(0,1), update, false, ""),
      flashRecord(prior, "那你怎么看？", false, ""),
    ]) {
      expect(JSON.stringify(turns)).not.toContain(old);
      expect(JSON.stringify(turns)).toContain(now);
    }
    expect(flashRecord(prior, "你呢？",false,"")[0].content).not.toMatch(/改变你的理解|change your answer/);
    expect(prior).toEqual([user(text),user(update)]);
  });
  it.each([
    ["我走了三公里，他走了七公里。", "更正，是六公里。"],
    ["我花了四小时。", "更正，是六公里。"],
    ["如果我再走三公里会怎么样？", "更正，是六公里。"],
    ["我走了三公里。", "其实我又走了六公里。"],
    ["他说“前面三公里”。", "更正，是六公里。"],
  ])("leaves mixed, quoted and ambiguous accounts alone · %s", (text,update) => {
    expect(flashRecord([user(text)],update,false,"")[0].content).toContain(text);
  });
});
