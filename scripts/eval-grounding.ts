// Run against a preview or the public site using synthetic inputs only.
// node --import tsx scripts/eval-grounding.ts http://127.0.0.1:3261
import assert from "node:assert/strict";
import { readEvents } from "../src/lib/ai/client";
import { tableHistory } from "../src/lib/ai/perspective";
import type { GuestId } from "../src/lib/guests";
import type { Line } from "../src/components/useConversation";

const site = new URL(process.argv[2] || "http://127.0.0.1:3000").origin;
const lines: Line[] = [];
const story = "我把一张蓝色电影票夹在旧词典里，已经五年了。到底舍不得扔掉的是什么？";

async function turn(view: GuestId, content: string) {
  const prior = tableHistory(lines, view, content);
  const user: Line = { role: "user", view, content };
  const reply: Line = { role: "assistant", view, content: "" };
  const response = await fetch(site + "/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ language: "zh", personaId: view, messages: [...prior, user], showOpening: !lines.length }),
    signal: AbortSignal.timeout(75_000),
    redirect: "error",
  });
  assert(response.ok && response.body, "HTTP " + response.status);
  await readEvents(response.body, frame => {
    if (frame.event === "text") reply.content += frame.data.text;
    if (frame.event === "sources") reply.sources = frame.data;
    if (frame.event === "done") {
      reply.mode = frame.data.mode;
      reply.receipt = frame.data.receipt;
      console.log(view, reply.mode, frame.data.provider ?? "", reply.content);
    }
  });
  assert(reply.mode && reply.content);
  lines.push(user, reply);
  return reply;
}

for (const correct of [false, true]) {
  lines.length = 0;
  const first = await turn("beauvoir", story);
  assert.equal(first.mode, "live");
  assert.match(first.content, /旧词典/);
  assert.doesNotMatch(first.content, /撕|红色/);
  if (correct) {
    const facts = await turn("beauvoir", "我没有撕掉它。票还夹在旧词典里。请只说我实际做了什么。");
    assert.equal(facts.mode, "memory");
    assert.match(facts.content, /蓝色电影票夹在旧词典里/);
    assert.doesNotMatch(facts.content, /撕/);
    assert.match((await turn("beauvoir", "这句是原话吗？")).content, /你提供的信息/);
  }
  const other = await turn("lacan", correct ? "那你怎么看呢？" : "那你呢？");
  assert.equal(other.mode, "live");
  assert.match(other.content, /旧词典/);
  assert.doesNotMatch(other.content, /原话吗|撕|我呢/);
  assert.notEqual(first.content, other.content);
  const answer = await turn("lacan", "我刚才说的电影票是什么颜色的，夹在哪里？只回答这两个事实。");
  assert.equal(answer.mode, "memory");
  assert.equal(answer.content, "蓝色，旧词典里。");
}
const concept = await turn("lacan", "换个话题。请用一个生活中的例子解释拉康的镜像阶段。");
assert.equal(concept.mode, "live");
assert.match(concept.content, /完整.*形象/);
assert(concept.sources?.some(s => s.section === "镜像阶段" && s.used && s.license === "original-summary"));
assert.match((await turn("lacan", "这句话是原话吗？")).content, /编辑札记/);
assert.doesNotMatch((await turn("lacan", "刚才那张电影票是什么颜色？")).content, /蓝色/);

for (const color of ["绿色", ""]) {
  lines.length = 0;
  await turn("husserl", "我把一枚" + color + "纽扣放在抽屉里。为什么我一直留着它？");
  const detail = await turn("husserl", "刚才我说的纽扣是什么颜色的，放在哪里？");
  assert.equal(detail.content, (color || "你没提到颜色") + "，抽屉里。");
}
lines.length = 0;
const named = await turn("beauvoir", "请用一个生活中的例子解释拉康的镜像阶段。");
assert.equal(named.mode, "live");
assert(named.sources?.some(s => s.used && s.section === "镜像阶段" && s.author.includes("拉康")));
const more = await turn("beauvoir", "再举个例子");
assert.equal(more.mode, "live");
assert(more.sources?.some(s => s.used && s.section === "镜像阶段"));
assert.notEqual(named.content, more.content);
console.log("Grounding replay passed.");
