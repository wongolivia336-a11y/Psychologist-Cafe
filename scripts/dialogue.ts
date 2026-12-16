import assert from "node:assert/strict";
import { readEvents } from "../src/lib/ai/client";
import type { ChatMessage, StreamEvent } from "../src/lib/ai/contract";
import { recallNotes } from "../src/lib/notes";

const endpoint = new URL("/api/chat", process.env.CAFE_BASE_URL ?? "http://127.0.0.1:3000");
const book = ["我在一家剧院管灯光，每周一才休息。", "我养了一只叫松饼的猫，最爱躲到乐谱架下面。"]
  .map((text, i) => ({ id: String(i), text, guest: "all" as const, savedAt: i }));
const cases = [
  [
    "一歇下来就自责。今天轮休，我居然把公司群翻了三遍，好像在等谁叫我回去。",
    "说得有点抽象，能不能举个例子？",
    "再举个例子，换个完全不同的地方。",
  ],
  ["还记得松饼喜欢躲在哪儿吗？", "那拉康的镜像阶段说的是什么，能用一句话解释吗？"],
  ["在这件事上，我想用自己的话再说一遍。", "你还记得我在北极养的企鹅叫什么吗？"],
];
const memory = new Set([cases[1][0], cases[2][1]]);

for (const questions of cases) {
  const messages: ChatMessage[] = [];
  for (const content of questions) {
    const notes = recallNotes(book, "all", content).map(n => n.text);
    messages.push({ role: "user", content });
    const start = performance.now();
    const res = await fetch(endpoint, {
      method: "POST", headers: { "Content-Type": "application/json" }, redirect: "error",
      body: JSON.stringify({ messages, notes }), signal: AbortSignal.timeout(65_000),
    });
    assert(res.ok && res.body, "Chat HTTP " + res.status);
    const events: StreamEvent[] = [];
    let first = 0;
    await readEvents(res.body, event => {
      if (!first && event.event === "text") first = Math.round(performance.now() - start);
      events.push(event);
    });
    const answer = events.filter(e => e.event === "text").map(e => e.data.text).join("").trim();
    const result = events.find(e => e.event === "done")?.data;
    const sources = events.find(e => e.event === "sources")?.data.map(s => s.section) ?? [];
    assert(result && answer);
    const { receipt, ...metrics } = result;
    console.log(JSON.stringify({ content, answer, sources, notes: notes.length, ...metrics,
      firstMs: first, totalMs: Math.round(performance.now() - start) }));
    assert.equal(result.mode, memory.has(content) ? "memory" : "live");
    assert(!messages.some(m => m.role === "assistant" && m.content === answer), "Repeated answer");
    if (questions === cases[0]) assert.equal(sources[0], "享受的命令");
    if (content === cases[1][0]) assert.equal(answer, "手记里写着「" + book[1].text + "」");
    if (content === cases[1][1]) assert.doesNotMatch(answer, /猫|松饼|谱架/);
    if (content === cases[2][1]) assert.equal(answer, "我没找到这段记录。");
    messages.push({ role: "assistant", content: answer, receipt });
  }
}
