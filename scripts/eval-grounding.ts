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

// Keep semantic review separate from HTTP/SSE integrity. Report every
// mismatch, even when a free-form response fails the first word check.
const issues: string[] = [];
let turnNumber = 0;
function check(predicate: unknown, description: string) {
  if (!predicate) issues.push("Turn " + turnNumber + " · " + description);
}

async function turn(view: GuestId, content: string) {
  turnNumber++;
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
  check(first.mode === "live", "expected live, got " + first.mode);
  check(/旧词典/.test(first.content), "literal detail 旧词典 omitted, review context");
  check(!/撕|红色/.test(first.content), "review possible invented action, wrong color or echo");
  if (correct) {
    const facts = await turn("beauvoir", "我没有撕掉它。票还夹在旧词典里。请只说我实际做了什么。");
    check(facts.mode === "memory", "expected memory, got " + facts.mode);
    check(/蓝色电影票夹在旧词典里/.test(facts.content), "missing account");
    check(!/撕/.test(facts.content), "review possible invented action, wrong color or echo");
    check(/你提供的信息/.test((await turn("beauvoir", "这句是原话吗？")).content), "wrong attribution");
  }
  const other = await turn("lacan", correct ? "那你怎么看呢？" : "那你呢？");
  check(other.mode === "live", "expected live, got " + other.mode);
  check(/旧词典/.test(other.content), "literal detail 旧词典 omitted, review context");
  check(!/原话吗|撕|我呢/.test(other.content), "review possible invented action, wrong color or echo");
  check(first.content !== other.content, "identical readings");
  const answer = await turn("lacan", "我刚才说的电影票是什么颜色的，夹在哪里？只回答这两个事实。");
  check(answer.mode === "memory", "expected memory, got " + answer.mode);
  check(answer.content === "蓝色，旧词典里。", "wrong color or location");
}
const concept = await turn("lacan", "换个话题。请用一个生活中的例子解释拉康的镜像阶段。");
check(concept.mode === "live", "expected live, got " + concept.mode);
check(/完整.*形象/.test(concept.content), "review explanation of bodily unity");
check(concept.sources?.some(s => s.section === "镜像阶段" && s.used && s.license === "original-summary"), "missing citation to the reading note");
check(/编辑札记/.test((await turn("lacan", "这句话是原话吗？")).content), "reading note not traced");
check(!/蓝色/.test((await turn("lacan", "刚才那张电影票是什么颜色？")).content), "fact crossed a topic boundary");

for (const color of ["绿色", ""]) {
  lines.length = 0;
  await turn("husserl", "我把一枚" + color + "纽扣放在抽屉里。为什么我一直留着它？");
  const detail = await turn("husserl", "刚才我说的纽扣是什么颜色的，放在哪里？");
  check(detail.content === (color || "你没提到颜色") + "，抽屉里。", "wrong or invented detail");
}
lines.length = 0;
const named = await turn("beauvoir", "请用一个生活中的例子解释拉康的镜像阶段。");
check(named.mode === "live", "expected live, got " + named.mode);
check(named.sources?.some(s => s.used && s.section === "镜像阶段" && s.author.includes("拉康")), "named author note not cited");
const more = await turn("beauvoir", "再举个例子");
check(more.mode === "live", "expected live, got " + more.mode);
check(more.sources?.some(s => s.used && s.section === "镜像阶段"), "follow-up did not cite note");
check(named.content !== more.content, "example repeated");
if (issues.length) {
  console.error(issues.join("\n"));
  throw Error(issues.length + " checks failed in " + turnNumber + " turns");
}
console.log("Grounding replay passed.");
