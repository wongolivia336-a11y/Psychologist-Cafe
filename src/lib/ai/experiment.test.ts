import { afterEach, describe, expect, it, vi } from "vitest";
import { getPersona } from "../personas";
import { recallNotes, rememberRequest, type Note } from "../notes";
import type { Retrieved } from "../rag/types";
import { requestSchema, type StreamEvent } from "./contract";
import { runTurn } from "./agent";
import { jevConfig, rerank } from "./jev";
import { prepareReadings, retrievalQuery, selectReadings } from "./reading";
import { history } from "./history";

const reader = getPersona("all")!;
const input = (text: string) => requestSchema.parse({messages: [{ role: "user", content: text }]});
const signal = new AbortController().signal;
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("same candidates, separate rankings", () => {
  const docs = ["甲", "乙", "丙"].map((section, i): Retrieved => ({
    id: String(i), section, text: section, tags: [], philosopher: "husserl",
    meta: { sourceId: "notes", lang: "zh", license: "original-summary", title: "测试", author: "作者" },
    via: ["concept"], score: 3 - i,
  }));

  it("routes only the corresponding credential and sorts by id, never response order", async () => {
    vi.stubEnv("TYPESAFE_API_KEY", "direct-test");
    vi.stubEnv("AI_GATEWAY_API_KEY", "gateway-test");
    const mock = vi.fn(async (url: string, init: RequestInit) => {
      expect(url).toBe("https://api.typesafe.ai/v1/systemone");
      expect(init.headers).toMatchObject({ Authorization: "Bearer direct-test" });
      const data = JSON.parse(String(init.body));
      expect(data.model).toBe("jev-latest");
      expect(data.questions.p0.type).toBe("noul");
      expect(data.state.passages).toHaveLength(3);
      return Response.json({ model: "jev-test", answers: {
        p2: { type: "noul", noul: 0.4 }, p0: { type: "noul", noul: 0.1 }, p1: { type: "noul", noul: 0.9 },
      } });
    });
    vi.stubGlobal("fetch", mock);
    const { ranked } = await rerank("测试", docs, signal);
    expect(ranked.map(r => r.hit.section)).toEqual(["乙","丙","甲"]);
    vi.stubEnv("TYPESAFE_API_KEY", "");
    expect(jevConfig()).toMatchObject({ token: "gateway-test", model: "typesafe-ai/jev",
      url: "https://ai-gateway.vercel.sh/typesafe/v1/systemone" });
  });

  it("keeps notes out of reranking and uses the original choices on 403", async () => {
    vi.stubEnv("TYPESAFE_API_KEY", "test");
    vi.stubEnv("CAFE_RANKER", "jev");
    const req = input("一歇下来我就自责");
    req.notes.push("私人的手记");
    const mock = vi.fn(async (_url: string, init: RequestInit) => {
      expect(String(init.body)).not.toContain("私人的手记");
      return new Response(null, { status: 403 });
    });
    vi.stubGlobal("fetch", mock);
    const decision = await selectReadings(reader, req, signal);
    expect(mock).toHaveBeenCalledTimes(1);
    expect(decision.ranking).toBe("unavailable");
    expect(decision.sources[0].section).toBe("享受的命令");
    await selectReadings(reader, req, signal, true);
    expect(mock).toHaveBeenCalledTimes(1);
  });

  it("does not turn a partial model response into a scored experiment", async () => {
    vi.stubEnv("TYPESAFE_API_KEY", "test");
    vi.stubGlobal("fetch", async () => Response.json({ model: "jev-test", answers: { p0: {type: "noul", noul: 1} } }));
    await expect(rerank("测试", docs, signal)).rejects.toThrow();
  });

  it("follows elaboration, then switches to a named subject", async () => {
    const req = input("周末一闲下来就自责");
    req.messages.push({role: "user", content: "说得有点抽象，能不能举个例子？"});
    expect(retrievalQuery(req)).toBe("周末一闲下来就自责");
    req.messages.push({role: "user", content: "那拉康怎么讲镜像阶段？"});
    const plan = await prepareReadings(reader, req, signal, true);
    expect(plan.candidates.every(p => p.philosopher === "lacan")).toBe(true);
    expect(plan.local[0].section).toBe("镜像阶段");
  });

  it("can give two distinct examples offline", async () => {
    const req = input("放假反而会内疚");
    const seen = new Set<string>();
    for (let i = 0; i < 3; i++) {
      const frames: StreamEvent[] = [];
      await runTurn(reader, req, signal, e => frames.push(e), {localOnly:true});
      const content = frames.filter(e => e.event === "text").map(e => e.data.text).join("");
      expect(content.length).toBeGreaterThan(30);
      seen.add(content);
      req.messages.push({ role:"assistant", content }, { role:"user", content:"再举个例子" });
    }
    expect(seen.size).toBe(3);
  });
});

describe("notes at the browser boundary", () => {
  it("quotes only the saved record, or acknowledges a miss without calling any model", async () => {
    vi.stubEnv("CAFE_LLAMA_PORT", "18337");
    const mock = vi.fn();
    vi.stubGlobal("fetch", mock);
    const req = input("还记得松饼喜欢躲在哪里吗？");
    for (const notes of [["松饼喜欢躲在谱架下面。"], []]) {
      const frames: StreamEvent[] = [];
      await runTurn(reader, { ...req, notes }, signal, f => frames.push(f));
      expect(frames[0]).toMatchObject({data:{text:notes.length ? "手记里写着「松饼喜欢躲在谱架下面。」" : "我没找到这段记录。"}});
      expect(frames.at(-1)).toMatchObject({data:{mode:"memory"}});
    }
    expect(mock).not.toHaveBeenCalled();
  });
  it("limits a new author's independent question to the current topic", () => {
    const req = input("你还记得我家的猫吗？");
    const next = {role:"user" as const,content:"拉康的镜像阶段是什么？"};
    req.messages.push({role:"assistant",content:"手记里写着「我的猫叫松饼。」"}, next);
    expect(history(reader, req)).toEqual([next]);
  });
  const note: Note = { id: "a", text: "休息时常常有负罪感", guest: "all", savedAt: 10 };
  it("saves only explicit instructions", () => {
    expect(rememberRequest("请记住，我的猫叫松饼。")).toBe("我的猫叫松饼。");
    expect(rememberRequest("你还记得我的猫吗？")).toBeUndefined();
    expect(rememberRequest("我想永远记住，今晚的月亮。")).toBeUndefined();
  });
  it("matches paraphrases, deduplicates and respects exclusions", () => {
    const book = [note, { ...note, id: "b", savedAt: 20 }];
    expect(recallNotes(book,"all","我一歇下来就自责。").map(n=>n.id)).toEqual(["b"]);
    for (const text of ["别提之前休息的事", "还记得我家的仓鼠吗？", "什么是时间？"]) {
      expect(recallNotes(book,"all",text)).toEqual([]);
    }
    expect(recallNotes(book,"lacan","休息")).toEqual([]);
  });
  it("needs corroboration for a theme with no shared terms", () => {
    const lighting = { ...note, text: "我在一家剧院管灯光，每周一才休息。" };
    const praise = { ...note, text: "我很怕朋友的评价，经常下意识地讨好人。" };
    expect(recallNotes([lighting],"all","一歇下来就自责。")).toHaveLength(0);
    expect(recallNotes([praise],"all","最近总想着要得到别人的认可。")).toEqual([praise]);
  });
});

it("decodes llama.cpp chunks, keeps references in range, and signs the result", async () => {
  vi.stubEnv("CAFE_LLAMA_PORT","18337");
  vi.stubEnv("CAFE_RANKER","local");
  const req = input("为什么连休息都让我有负罪感？");
  const mock = vi.fn(async () => new Response(
    ["休息也被打分了 ", "[", "1]", "。", "还会怎样？[99]"].map(content =>
      "data: " + JSON.stringify({ choices:[{delta:{content}}] }) + "\n\n").join("") + "data: [DONE]\n\n"
  ));
  vi.stubGlobal("fetch", mock);
  const frames: StreamEvent[] = [];
  await runTurn(reader, req, signal, f => frames.push(f));
  const content = frames.filter(f=>f.event==="text").map(f=>f.data.text).join("");
  const done = frames.find(f=>f.event==="done")?.data;
  expect(done).toMatchObject({mode:"live",provider:"llama.cpp"});
  expect(content).toBe("休息也被打分了。还会怎样？");
  expect(frames.find(f=>f.event==="sources")?.data.filter(s=>s.used)).toHaveLength(1);
  req.messages.push({role:"assistant", content, receipt:done?.receipt}, {role:"user",content:"具体说说"});
  expect(history(reader,req)[1]).toEqual({role:"assistant",content});
});
