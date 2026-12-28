// Synthetic conversations only. Exercise the production turn router, RAG and signed history.
// CAFE_LLAMA_PORT=<loopback port> or CAFE_BACKEND=embedded CAFE_GGUF=<pinned local weights>.
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { runTurn } from "../src/lib/ai/agent";
import { requestSchema, type ChatMessage, type StreamEvent } from "../src/lib/ai/contract";
import { tableHistory } from "../src/lib/ai/perspective";
import { provider } from "../src/lib/ai/provider";
import { PERSONAS } from "../src/lib/personas";

const cases = [
  ["我把猫的饭盆挪回厨房，它又推到了门口。到底是谁在训练谁？","刚看了监控，推盆的是扫地机器人，猫只在旁边看。","那开头那个玩笑，还能成立一半吗？说说你的理由。"],
  ["我拿到了外派的机会，家里却默认我会留下照顾外婆。我连拒绝谁都不知道。","其实外婆想让我去，她自己报了社区午餐。舅舅一直没表态。","我卡在那个默认上。你觉得该跟谁谈，谈什么？"],
  ["地铁口有个拉琴的人，今早没来，我第一次听清了扶梯的声音。安静也有形状吗？","我戴着降噪耳机，扶梯声更像是脚底传来的。","把最初那个问题重新问得准确一点吧。"],
  ["公司说自愿参加读书会，却每周晒缺席名单。哈哈，算哪门子自愿？","名单只有我在看，奖金也不挂钩。可我每周还是去。","如果明天撤掉它，你还坚持原先的看法吗？"],
  ["我姐寄给我的毛衣袖子一长一短。我穿去上班反而挺开心的。为什么？","不对，毛衣是买的，她不会织。袖子是我自己剪的。","说回我穿着它去上班这件事，你会怎么理解？"],
  ["刚搬完家，半夜伸手总摸到一面空墙。我明明知道灯开关换边了。","昨晚客厅停电，手伸过去的时候我突然笑了。","知道和学会之间，差的到底是什么？用我的事讲。"],
  ["读小说时我先看结局，这样还算真的经历了悬念吗？","我知道凶手是谁，但完全猜不到女主会不会原谅他。","所以悬念到底是书里的，还是我带进去的？"],
  ["同事在群里夸我靠谱。我打了个谢谢，又一个字一个字删了。","补一句，我当时正在替他顶第三个夜班。他没提换班的事。","别劝我辞职。你听见这句夸奖里有什么问题？"],
  ["面包店每天关门前把剩下的面包送给邻居。我总绕远路去买最后一个。","我不是怕浪费。我就是想被那个店员叫一声老客。","如果换成自助结账，我的绕路还有什么意思？"],
  ["奶奶去世后我偶尔给她的旧号码发天气。今天那头回了个问号。","我只回了一句抱歉，没有再打扰新机主。","你觉得我最初那几句天气是说给谁的？"],
  ["两个朋友吵架，都把聊天截图发给我。我不想当裁判，又怕沉默算站队。","后来发现两张图都裁掉了开头，而且裁掉的长度不同。","现在你会怎么回答最开始的两难？"],
  ["每次旅行我最喜欢的竟然是候车。到地方反倒不知道该干什么。","上次火车晚点四十分钟，我一点都不急。同行的人急坏了。","同一段空白，为什么对我俩差那么多？"],
  ["如果机器写的诗让我哭了，知道作者是谁还重要吗？","我刚才说的是假设。我实际读到的是爸爸手抄的一首旧诗，作者不详。","你能用这个新细节反驳一下自己的第一反应吗？"],
  ["我学了半年手语，第一次跟楼下邻居聊成的居然是电梯坏了。那天特别开心。","更正一下，半年是我来这里的时间，手语才学了三周。","把时间弄清楚后，你对那次聊天的理解变了吗？"],
  ["I rehearse asking for a raise in the shower. At work I just ask about the weather. What's going on?","My manager is my younger brother. We inherited this shop together.","Does that change what you heard in my first question? Be specific."],
];

if (!["llama.cpp","embedded"].includes(provider() ?? "") || process.env.VERCEL || process.env.CAFE_RANKER === "jev")
  throw new Error("Select a local model for this evaluation");
process.env.CAFE_RANKER = "local";
const file = process.argv[2] || ".audit/free.jsonl";
const count = Number(process.argv[3] || cases.length);
if (!Number.isInteger(count) || count < 1 || count > cases.length) throw new Error("Invalid case count");
const selected = process.argv[4]?.split(",").map(Number);
const slice = [...cases.slice(0,count).entries()].filter(([i]) => !selected || selected.includes(i+1));
if (!slice.length) throw new Error("No matching inputs");
mkdirSync(".audit", {recursive:true});
writeFileSync(file,"");
let live = 0, total = 0;
for (const [index, prompts] of slice) {
  for (const guest of PERSONAS) {
    const lines: (ChatMessage & { view: typeof guest.id; mode?: string })[] = [];
    for (const [round, content] of prompts.entries()) {
      const prior = tableHistory(lines, guest.id, content);
      const user = {role:"user" as const,content,view:guest.id};
      const input = requestSchema.parse({
        language: /^[A-Z]/.test(prompts[0]) ? "en":"zh", personaId: guest.id, showOpening: !round,
        messages:[...prior,user],
      });
      const events: StreamEvent[] = [];
      const start = Date.now();
      try {
        await runTurn(guest, input, AbortSignal.timeout(75000), e => events.push(e));
      } catch (error) { console.error(index, guest.id, round, String(error)); }
      const done = events.find(e => e.event === "done")?.data;
      const answer = events.filter(e => e.event === "text").map(e=>e.data.text).join("");
      const used = events.find(e => e.event === "sources")?.data.filter(s=>s.used).map(s=>s.section);
      const row = {case:index+1, guest:guest.id, round:round+1, content, answer,
        mode:done?.mode ?? "error", provider:done?.provider, used, ms:Date.now()-start};
      appendFileSync(file, JSON.stringify(row)+"\n");
      total++;
      if (done?.mode === "live" && done.provider === provider() && answer.trim()) live++;
      if (!done || !answer) break;
      lines.push(user, {role:"assistant",content:answer,view:guest.id,mode:done.mode,receipt:done.receipt});
    }
  }
  console.log("case", index+1, live, "/", total, "live turns");
}
if (live !== total || total !== slice.length * PERSONAS.length * 3) process.exitCode = 1;
