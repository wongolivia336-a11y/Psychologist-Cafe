import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getPersona } from "../personas";
import { turnStyle } from "../prompt";
import { recallNotes, rememberRequest, remember, NOTE_LIMIT } from "../notes";
import { isInterruption } from "../voice/interruption";
import { runTurn } from "./agent";
import { composeChat } from "./chat-completions";
import { memoryLookup, activeMessages } from "./context";
import { requestSchema, type ChatMessage, type StreamEvent } from "./contract";
import { embedded } from "./embedded";
import { history, signReply } from "./history";
import { boundedHistory, tableHistory } from "./perspective";
import { retrievalQuery } from "./reading";

vi.mock("./embedded", () => ({ embedded: vi.fn() }));
const guest = getPersona("lacan")!;
const story = "我把一张蓝色电影票夹在旧词典里，已经五年了。到底舍不得扔掉的是什么？";
const correction = "我没有撕掉它。票还夹在旧词典里。请只说我实际做了什么。";
const lookup = "我刚才说的电影票是什么颜色的，夹在哪里？只回答这两个事实。";
const user = (content: string) => ({role: "user" as const, content});
const answer = (content: string) => ({role: "assistant" as const, content, receipt: signReply(guest, content)});
const body = (...messages: (string | ChatMessage)[]) => requestSchema.parse({
  personaId: "lacan", messages: messages.map(m => typeof m === "string" ? user(m) : m),
});
const recall = (...turns: (string | ChatMessage)[]) => memoryLookup("lacan", body(...turns));
const previous = [user(story), answer("你撕掉了票。")];
const table = previous.map(m => ({...m, view:"beauvoir" as const}));
beforeEach(() => {
  vi.stubEnv("CAFE_BACKEND", "embedded");
  vi.stubEnv("CAFE_ENCODER", "off");
  vi.stubEnv("CAFE_RANKER", "local");
});
afterEach(() => { vi.resetAllMocks(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("authority of the speaker", () => {
  it.each(["不对，我还留着它。", correction, "你误会了，我没有撕票。", "I didn't tear anything."])("drops the prior inference on this and later turns · %s", q => {
    const input = body(...previous, q);
    expect(turnStyle(guest, input).correction).toBe(true);
    expect(history(guest, input)).toEqual([user(story),user(q)]);
    expect(history(guest, body(...previous, q, answer("明白了。"), "继续"))).not.toContainEqual({role:"assistant",content:previous[1].content});
  });
  it("does not assume every denial is a correction", () => {
    expect(turnStyle(guest, body("我没有带伞。")).correction).toBe(false);
  });
  it("does not treat an unsupported statement, signed or not, as a fact", () => {
    expect(recall(...previous, correction)).toContain("旧词典");
    expect(recall(story, answer("是红色，在车上。"), lookup)).toBe("蓝色，旧词典里。");
    expect(recall(story, "你还记得电影票是什么颜色吗？")).toContain("蓝色");
    expect(recall(story, "你还记得我为什么舍不得吗？")).toBeUndefined();
  });
  it.each([
    ["我把绿色电影票放在抽屉里。","绿色，抽屉里。"],
    ["我把电影票放在抽屉里。","你没提到颜色，抽屉里。"],
    ["我的电影票夹在词典里。","你没提到颜色，词典里。"],
  ])("uses the specific account · %s", (account,expected) => {
    expect(recall(account, "是不是一张红色电影票？", lookup)).toBe(expected);
  });
  it("keeps the unmodified location while updating a color", () => {
    expect(recall(story, "更正，其实是绿色的。", lookup)).toBe("绿色，旧词典里。");
  });
  it("does not mistake the color of a container for its contents", () => {
    expect(recall("我把电影票夹在红色笔记本里。",lookup)).toBe("你没提到颜色，红色笔记本里。");
    expect(recall("我把绿色纽扣放在抽屉里，为什么不想扔掉它？","刚才我说的纽扣是什么颜色？")).toBe("绿色。");
  });
  it("traces a factual answer back to the speaker without trusting unsigned prose", async () => {
    const frames: StreamEvent[] = [];
    await runTurn(guest,body(...previous,correction),new AbortController().signal,e=>frames.push(e));
    const done = frames.find(e=>e.event==="done")!.data;
    const content = frames.find(e=>e.event==="text")!.data.text;
    expect(content).toContain("我把一张蓝色电影票");
    for (const suffix of ["", "改"]) {
      const messages = body(story,correction,{role:"assistant",content:content+suffix,receipt:done.receipt},"这句话是原话吗？");
      const events: StreamEvent[] = [];
      await runTurn(guest,messages,new AbortController().signal,e=>events.push(e));
      expect(events.find(e=>e.event==="text")!.data.text.includes("你提供的信息")).toBe(!suffix);
    }
    expect(embedded).not.toHaveBeenCalled();
  });
  it("does not infer objects from a photo palette", async () => {
    const frames: StreamEvent[]=[];
    await runTurn(guest,{...body("照片里有什么？"),dish:{colors:["蓝色"],items:[]}},new AbortController().signal,e=>frames.push(e));
    expect(frames[0]).toMatchObject({event:"text",data:{text:expect.stringContaining("取色") }});
    expect(embedded).not.toHaveBeenCalled();
  });
  it("can recall different objects in another language", () => {
    const input = body("I kept a blue scarf in my suitcase.", "What color was the scarf?");
    expect(memoryLookup("lacan",{...input,language:"en"})).toBe("blue.");
  });
});

describe("hand-off and context budget", () => {
  it.each(["那你呢？","那你怎么看呢？","What about you?"])("skips source checks and requests for examples · %s", q => {
    const lines = [...table, user("再举个例子"),answer("举例"),user("这句是原话吗？"),answer("解读")];
    const prior = tableHistory(lines.map(m => ({...m,view:"beauvoir"})), "lacan", q);
    expect(prior).toEqual([user(story)]);
    expect(retrievalQuery(body(...prior,q))).toBe(story);
  });
  it("carries the amendment, never an earlier reply or a note", () => {
    const lines = [...table, { ...user(correction), view:"beauvoir" as const }, {...answer("复述"), mode:"memory", view:"beauvoir" as const}];
    expect(tableHistory(lines, "lacan", "那你呢？")).toEqual([user(story),user(correction)]);
    expect(tableHistory(lines,"lacan","你还记得我说过什么？")).toEqual([]);
  });
  it("keeps the topic break on the next turn on both sides of the request", () => {
    const later = [user("那你呢？"),answer("嗯。"),user("换个话题"),answer("好。")];
    const prior = tableHistory([...table,...later.map(t=>({...t,view:"lacan" as const}))],"lacan","再举个例子");
    expect(prior.map(m => m.content)).toEqual(["换个话题","好。"]);
    expect(activeMessages([...previous,...later]).map(m=>m.content)).toEqual(["换个话题","好。"]);
    expect(recall(story,"换个话题",lookup)).not.toContain("蓝色");
  });
  it("preserves the scene after 30 lines and up to the actual model call", async () => {
    const chat = boundedHistory([user(story), ...Array.from({length:20},()=>[user("那你呢？"),answer("我呢？")]).flat()]);
    expect(chat.length).toBeLessThanOrEqual(30);
    vi.mocked(embedded).mockImplementationOnce(async function*(){yield "答复。";});
    await composeChat("embedded",guest,body(...chat,lookup),[],false,new AbortController().signal,vi.fn());
    expect(vi.mocked(embedded).mock.calls[0][0].some(m=>m.content.includes(story))).toBe(true);
  });
  it("delivers the actual model stream, without ranking prewritten replies", async () => {
    const pieces = ["此处是模型", "临时组织的追问。"];
    vi.mocked(embedded).mockImplementationOnce(async function*(){yield* pieces;});
    const frames: StreamEvent[]=[];
    await runTurn(guest,body(story,"那你呢？"),new AbortController().signal,e=>frames.push(e));
    const prompt = vi.mocked(embedded).mock.calls[0][0];
    expect(prompt[0].content).not.toContain("电影票");
    expect(prompt.at(-1)?.content).toContain(story);
    expect(JSON.stringify(prompt)).not.toMatch(/只输出字母|A or B/);
    expect(frames.filter(f=>f.event==="text").map(f=>f.data.text).join("")).toBe(pieces.join(""));
    expect(frames.at(-1)?.data).toMatchObject({mode:"live"});
  });
  it("uses a reading as evidence and streams a newly generated example", async () => {
    const input = body("换个话题。请用一个生活中的例子解释拉康的镜像阶段。");
    const frames: StreamEvent[]=[];
    vi.mocked(embedded).mockImplementationOnce(async function*(){yield "镜中的舞步和脚下的踉跄。[1]";});
    await runTurn(guest,input,new AbortController().signal,e=>frames.push(e));
    expect(vi.mocked(embedded).mock.calls[0][0][0].content).toContain("镜像阶段");
    expect(frames.find(e=>e.event==="sources")?.data[0]).toMatchObject({section:"镜像阶段",used:true,license:"original-summary"});
    expect(frames.filter(f=>f.event==="text").map(f=>f.data.text).join("")).toBe("镜中的舞步和脚下的踉跄。");
  });
  it.each(["beauvoir", "zizek", "merleau-ponty", "husserl"])("looks up an explicitly named author from %s and on follow-up", async id => {
    const input = body("请用一个生活中的例子解释拉康的镜像阶段。");
    input.personaId = id;
    const examples = new Set<string>();
    for (let round = 0; round < 2; round++) {
      const frames: StreamEvent[] = [];
      vi.mocked(embedded).mockImplementationOnce(async function*(){yield "新例子" + round + "。[1]";});
      await runTurn(getPersona(id)!,input,new AbortController().signal,e=>frames.push(e));
      expect(frames.find(e=>e.event==="sources")?.data[0]).toMatchObject({section:"镜像阶段",author:"雅克·拉康",used:true});
      const content = frames.filter(f=>f.event==="text").map(f=>f.data.text).join("");
      examples.add(content);
      input.messages.push({role:"assistant",content},user("再举个例子"));
    }
    expect(examples.size).toBe(2);
    expect(embedded).toHaveBeenCalledTimes(2);
  });
});

describe("local controls", () => {
  it.each(["记住，和记得有什么区别？","记住，和记得有什么区别","记下，是什么意思","Remember, what do you mean?"])("never autosaves a question · %s", q => {
    expect(rememberRequest(q)).toBeUndefined();
  });
  it("saves direct requests, but omits notes on a new topic", () => {
    expect(rememberRequest("记住，我的猫叫松饼。")).toBe("我的猫叫松饼。");
    const notes = [{id:"1",text:story,guest:"lacan" as const,savedAt:0}];
    expect(recallNotes(notes,"lacan","换个话题，电影票可以转让吗？")).toEqual([]);
  });
  it("never writes over a full or inaccessible notebook", () => {
    const setItem=vi.fn();
    const getItem=vi.fn().mockReturnValue(JSON.stringify(Array.from({length:NOTE_LIMIT},(_,i)=>({id:String(i),guest:"lacan",text:"句"+i,savedAt:i}))));
    vi.stubGlobal("localStorage",{getItem,setItem});
    expect(()=>remember("lacan","新的一句")).toThrow();
    getItem.mockImplementation(()=>{throw Error("denied");});
    expect(()=>remember("lacan","新的一句")).toThrow();
    expect(setItem).not.toHaveBeenCalled();
  });
  it("respects a final stop command without cancelling on partial echo", () => {
    for(const cmd of ["停","stop"]){
      const playing = cmd==="停"?"可以先停下来想想。":"We can stop for now.";
      expect(isInterruption(cmd,false,playing)).toBe(false);
      expect(isInterruption(playing,true,playing)).toBe(false);
      expect(isInterruption(cmd,true,playing)).toBe(true);
    }
  });
});
