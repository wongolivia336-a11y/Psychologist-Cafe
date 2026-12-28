import { describe, expect, it } from "vitest";
import { requestSchema, type ChatMessage } from "./contract";
import { compactHistory, speakerRecord } from "./grounding";
import { memoryLookup } from "./context";
import { boundedHistory, tableHistory } from "./perspective";
import { history, signReply } from "./history";
import { getPersona } from "../personas";

const user = (content: string) => ({role:"user" as const, content});
const seat = getPersona("zizek")!;
const chat = (...messages: ChatMessage[]) => requestSchema.parse({personaId:seat.id, messages});
const reply = (content: string) => ({role:"assistant" as const, content, receipt:signReply(seat,content)});
const original = user("我以前跟妹妹在海边摆摊，每逢周日就卖旧书。");
const revision = user("说错了，是周六，周日只去进货。");
const detail = user("还有个细节，她会把收到的明信片挂出来。");

describe("episode memory", () => {
  it("looks up the requested subject, not the last nearby object", () => {
    const input = chat(user("我的紫色手套放在衣柜里。"), user("后来我把黄色帽子留在车上。"),
      user("刚才说的手套是什么颜色，在哪里？"));
    expect(memoryLookup(seat.id,input)).toBe("紫色，衣柜里。");
  });
  it("retrieves the correction attached to an earlier subject", () => {
    const input = chat(original,revision,user("我还养了一只叫元宵的小狗。"),user("还记得我摆摊是哪一天吗？"));
    expect(memoryLookup(seat.id,input)).toContain("周六");
  });
  it.each(["如果我哪天不想去了，算不算背弃承诺？","假如过几年我们换一座城呢？","试着反驳这个说法，哪一年开始重要吗？"])(
    "keeps hypotheticals in dialogue even if a date word appears · %s", question => {
      expect(memoryLookup(seat.id, chat(original, revision, user(question)))).toBeUndefined();
    });
  it("recalls a direct date question after a correction", () => {
    expect(memoryLookup(seat.id, chat(original, revision, user("摆摊是哪一天？")))).toContain("周六");
  });
  it("reserves space for a distant callback and its amendment", () => {
    const filler = Array.from({length:9},(_,i)=>user("唱片的故事"+i+"呀".repeat(850)));
    const input = chat(original,revision,...filler,user("说回之前的海边摆摊，你会怎么理解那段时间？"));
    expect(history(seat,input).slice(0,2)).toEqual([original,revision]);
    expect(memoryLookup(seat.id,input)).toBeUndefined();
  });
  it.each(["那天是星期几，摆摊是哪一天？", "你还记得我先前说摆摊是哪一天吗？", "Which day did I work?"])(
    "passes just the story across seats after a source check and factual recall · %s", q => {
      const lines = [original, reply("我以为你会回去。"), revision, reply("那样周日就空了。"),
        user("那句是原话吗？"), { ...reply("是解读。"), mode: "local" },
        user(q), { ...reply("周六。"), mode: "memory" }]
        .map(line => ({ ...line, view: seat.id }));
      expect(tableHistory(lines, "lacan", "那你呢？")).toEqual([original, revision]);
      expect(tableHistory(lines, "lacan", "换个话题")).toEqual([]);
    });
  it("does not cross a notebook lookup or a fresh topic even if phrased as a detail question", () => {
    for (const q of ["手记里说的是哪一天？", "换个话题，钥匙在哪里？", "Where did I keep my notes?"]) {
      const lines = [original, user(q), { ...reply("周六。"), mode: "memory" }]
        .map(line => ({ ...line, view: seat.id }));
      expect(tableHistory(lines, "lacan", "那你呢？")).toEqual([]);
    }
  });
  it("passes additions and revisions on an explicit hand-off, omitting the guest's gloss", () => {
    const lines = [original,reply("你大概很想退休。"),revision,detail,user("你说的这句话是哪本书里的？")]
      .map(line => ({...line,view:seat.id}));
    expect(tableHistory(lines,"lacan","那你呢？")).toEqual([original,revision,detail]);
    expect(tableHistory(lines,"lacan","我想聊聊另一件事。")).toEqual([]);
    const independent = user("音乐为什么会让时间变慢？");
    lines.push({...independent,view:seat.id});
    expect(tableHistory(lines,"lacan","你怎么看？")).toEqual([independent]);
  });
  it.each(["能不能具体一点？","再具体点呢？","再详细些","Tell me more."])("protects an intermediate revision from repeated requests · %s", request => {
    const many = Array.from({length:32},()=>[user(request),reply("再想一想。")]).flat();
    const context = boundedHistory([original,revision,...many,detail]);
    expect(context.slice(0,2)).toEqual([original,revision]);
    expect(context).toHaveLength(30);
    const compact = compactHistory(context);
    expect(compact).toContainEqual(revision);
    expect(compact).toContainEqual(original);
    expect(compact).toContainEqual(detail);
  });
  it("retains an actual objection but never turns a previous answer into a speaker assertion", () => {
    const guess = reply("可能是为了竞争。");
    const disputed = chat(original,guess,user("我不同意，你的理由是什么？"));
    const messages = history(seat,disputed);
    const turns = speakerRecord(messages.slice(0,-1),messages.at(-1)!.content,false,"");
    expect(turns.some(m=>m.role==="assistant" && m.content===guess.content)).toBe(true);
    expect(turns.at(-1)?.content).toContain(original.content);
    expect(turns.at(-1)?.content).not.toContain(guess.content);
  });
  it("does not route an ordinary clarification into a verbatim record", () => {
    const input = chat(original,reply("你们都去过。"),user("我没去过，是她一个人去的。"));
    expect(memoryLookup(seat.id,input)).toBeUndefined();
    expect(history(seat,input).every(m=>m.role==="user")).toBe(true);
  });
  it("retains an amendment as the latest evidence on subsequent turns", () => {
    const old = reply("所以是周日开张。");
    const input = chat(original,old,revision,reply("开门是周六。"),user("这件事还能怎么想？"));
    const previous = history(seat,input).slice(0,-1);
    const messages = speakerRecord(previous,"继续",false,"");
    expect(JSON.stringify(messages)).not.toContain(old.content);
    expect(messages.at(-1)?.content).toContain(revision.content);
    expect(messages.at(-1)?.content).not.toContain("开门是周六。");
  });
});
