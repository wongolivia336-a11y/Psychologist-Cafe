import { afterEach, describe, expect, it, vi } from "vitest";
import { getPersona, PERSONAS } from "../personas";
import { dialogueFrame } from "../prompt";
import { requestSchema, type ChatMessage } from "./contract";
import { composeChat } from "./chat-completions";
import { memoryLookup } from "./context";
import { history, signReply } from "./history";
import { handoffIndex, sharedAccount, tableHistory } from "./perspective";
import { prepareReadings, retrievalQuery } from "./reading";

const user = (content: string) => ({ role: "user" as const, content });
const setup = (messages: ChatMessage[]) => requestSchema.parse({ language: "zh", messages });
const story = user("我们搬离了码头。我每周还是绕过去。为什么总想在那里多走一段？");
const correction = user("更正一下，搬走的是我哥哥。我在码头上班。这样说来，你刚才的判断要改吗？");
const next = user("换你怎么看？");
const otherSeat = [story, { role: "assistant" as const, content: "你们搬到了山里。" }, correction]
  .map(line => ({ ...line, view: "beauvoir" as const }));

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("a shared story and independent interpretations", () => {
  it.each([
    ["更正一下，我没签合同。那你还会这么想吗？", "更正一下，我没签合同。"],
    ["其实是学校通知我的。你的结论会变吗？", "其实是学校通知我的。"],
    ["Actually, she left on Monday. Would you change your answer?", "Actually, she left on Monday."],
    ["I left the shop. Does this change your view?", "I left the shop."],
    ["朋友问我：“你的看法会变吗？”我没回答。", "朋友问我：“你的看法会变吗？”我没回答。"],
    ["我把闹钟留了下来。为什么我还会醒？", "我把闹钟留了下来。为什么我还会醒？"],
  ])("keeps the account intact · %s", (text, expected) => expect(sharedAccount(text)).toBe(expected));

  it("keeps an isolated challenge from replacing a scene and respects resets", () => {
    const table = [...otherSeat, { ...user("那你还这么想吗？"), view: "beauvoir" as const }];
    expect(tableHistory(table, "lacan", "What's your take?")).toEqual([story, correction]);
    expect(tableHistory(table, "lacan", "换个话题，从你的角度呢？")).toEqual([]);
    expect(tableHistory(table, "lacan", "跟你说件别的事。")).toEqual([]);
  });

  it("can start at a new seat with a detail lookup, then follow it with an interpretation", () => {
    const first = user("我把白色雨伞寄存在门卫室。");
    const updated = user("说错了，我把紫色雨伞寄存在门卫室。");
    const table = [first, updated].map(m => ({ ...m, view: "beauvoir" as const }));
    const question = "那把雨伞是什么颜色？";
    const prior = tableHistory(table, "lacan", question);
    expect(memoryLookup("lacan", setup([...prior, user(question)]))).toContain("紫色");
    const recall = [
      { ...user(question), view: "lacan" as const },
      { view: "lacan" as const, role:"assistant" as const, content:"紫色。", mode:"memory" },
    ];
    expect(tableHistory([...table,...recall], "lacan", "你怎么看？").slice(0,2)).toEqual([first, updated]);
    expect(tableHistory(table, "lacan", "手记里那把伞是什么颜色？")).toEqual([]);
    expect(tableHistory(table, "lacan", "明天什么时候下雨？")).toEqual([]);
  });

  it("carries corrected facts into every real outbound model payload, never a request to revise a different speaker", async () => {
    vi.stubEnv("CAFE_BACKEND", "deepseek");
    vi.stubEnv("DEEPSEEK_API_KEY", "unit-test");
    const outgoing: { role: string; content: string }[][] = [];
    vi.stubGlobal("fetch", vi.fn(async (_: string, options: RequestInit) => {
      outgoing.push(JSON.parse(String(options.body)).messages);
      return new Response('data: {"choices":[{"delta":{"content":"回应。"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n');
    }));
    for (const guest of PERSONAS) {
      const table = otherSeat.map(m => ({ ...m, view: guest.id === "beauvoir" ? "lacan" as const : m.view }));
      const body = setup([...tableHistory(table, guest.id, next.content), next]);
      expect(handoffIndex(body.messages)).toBe(2);
      expect(retrievalQuery(body)).not.toContain("判断要改");
      await composeChat("deepseek", guest, body, [], false, new AbortController().signal, vi.fn());
      const sent = outgoing.at(-1)!;
      expect(sent.map(m => m.role)).toEqual(["system", "user"]);
      expect(sent[1].content).toContain("搬走的是我哥哥");
      expect(sent[1].content).toContain("为什么总想在那里多走一段");
      expect(sent[1].content).toContain(next.content);
      expect(JSON.stringify(sent)).not.toMatch(/山里|判断要改/);
      expect(sent[0].content).not.toContain("码头");
      expect(sent[0].content).toContain("第一次开口");
    }
    expect(new Set(outgoing.map(m => m[0].content)).size).toBe(5);
  });

  it("retains the new speaker's own signed claim for a counterargument", () => {
    const guest = getPersona("zizek")!;
    const answer = "假如绕路也成了一条纪律呢？";
    const q = user("同一件事，试着反驳你自己。");
    const request = setup([story, correction, next, {
      role: "assistant", content: answer, receipt: signReply(guest, answer),
    }, q]);
    expect(handoffIndex(request.messages)).toBe(2);
    expect(history(guest, request).some(m => m.content === answer)).toBe(true);
    expect(dialogueFrame(guest, request, [], false)).toContain("相反的解释");
    expect(handoffIndex([story, { role:"assistant", content: answer }, q])).toBe(-1);
  });

  it("retrieves the current conceptual distinction within a personal story", async () => {
    vi.stubEnv("CAFE_ENCODER", "off");
    const body = setup([story, correction, next, user("还是刚才那件事。《逻辑研究》里的意向与充实有什么区别？")]);
    const plan = await prepareReadings(getPersona("husserl")!, body, new AbortController().signal, true);
    expect(plan.query).toContain("充实");
    expect(plan.query).toContain("哥哥");
    expect(plan.query).not.toContain("判断要改");
    expect(plan.local.some(h => h.section === "直观与充实")).toBe(true);
    expect(plan.local.some(h => h.meta.license === "public-domain" && h.section.startsWith("VI."))).toBe(true);
  });
});
