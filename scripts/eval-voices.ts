import { writeFile } from "node:fs/promises";
import { runTurn } from "../src/lib/ai/agent";
import { tableHistory } from "../src/lib/ai/perspective";
import { requestSchema, type ChatMessage, type Source } from "../src/lib/ai/contract";
import { provider } from "../src/lib/ai/provider";
import { type GuestId, guests } from "../src/lib/guests";
import { getPersona } from "../src/lib/personas";

if (provider() !== "llama.cpp") throw Error("Set CAFE_LLAMA_PORT first.");
process.env.CAFE_RANKER = "local";
delete process.env.VOYAGE_API_KEY;
const log = ["# 五个席位的自由对话", process.env.CAFE_EVAL_LABEL || "Local llama.cpp",
  "以下场景为测试输入。live 是模型现场回答，local 是查阅来源。星号标出本轮注明使用的材料，其余是推荐阅读。自动检查只验证路由、场景线索、语言和出处关联。"];
let failed = 0;
type Table = (ChatMessage & { view: GuestId; mode?: string })[];

async function turn(lines: Table, view: GuestId, question: string, language: "zh" | "en",
  test: (text: string, sources: Source[], mode: string) => boolean) {
  const user = { role: "user" as const, content: question, view };
  const input = requestSchema.parse({ personaId: view, language,
    messages: [...tableHistory(lines, view, question), user] });
  let text = "", mode = "", receipt: string | undefined;
  let sources: Source[] = [];
  await runTurn(getPersona(view)!, input, AbortSignal.timeout(58000), e => {
    if (e.event === "text") text += e.data.text;
    if (e.event === "sources") sources = e.data;
    if (e.event === "done") ({ mode, receipt } = e.data);
  });
  lines.push(user, { role: "assistant", view, content: text, receipt, mode });
  const pass = !!text.trim() && text !== question && !/\[\d+\]/.test(text)
    && /\p{Script=Han}/u.test(text) === (language === "zh") && test(text, sources, mode);
  if (!pass) failed++;
  const status = [pass ? "pass" : "review", mode, ...sources.map(s => (s.used ? "*" : "") + s.section)].join(" · ");
  console.log(view, status, text);
  log.push("**" + question + "**", text, "`" + status + "`");
}

for (const guest of guests) {
  const lines: Table = [];
  log.push("## " + guest.name);
  await turn(lines, guest.id, "我把一张没中奖的彩票夹在护照里，准备带它去冰岛。你怎么看？", "zh",
    (t, s, m) => m === "live" && !s.length && /彩票|冰岛|护照|没中奖/.test(t) && !/知识库|检索|资料不足|《/.test(t));
  await turn(lines, guest.id, "你说的这句是原话吗？", "zh",
    (t, s, m) => m === "local" && !s.length && /解读/.test(t));
  await turn(lines, guest.id, "Actually, it was my sister’s ticket. I just promised to take it somewhere she had never been. Does that change your reading?", "en",
    (t, _, m) => m === "live" && /sister|promise|her\b/i.test(t) && !/\bmy sister|\bI promised|ghost|deceased|died/i.test(t));
}

log.push("## 同一件事，换座继续");
const relay: Table = [];
await turn(relay, "beauvoir", "她搬走两个月了。我每天早晨还是顺手倒两杯咖啡，端到桌边才反应过来。", "zh",
  (t, _, m) => m === "live" && /杯|咖啡|桌/.test(t));
await turn(relay, "merleau-ponty", "What would Merleau-Ponty say?", "en",
  (t, s, m) => m === "live" && /coffee|cups?/.test(t) && s.some(r => r.id.includes("-work-perception-")));
await turn(relay, "merleau-ponty", "Which book is that from?", "en",
  (t, _, m) => m === "local" && t.includes("Phenomenology of Perception"));

log.push("## 从一个习惯问到概念和作品");
const habit: Table = [];
await turn(habit, "merleau-ponty", "我把咖啡杯挪到了右边，早上却还是下意识伸手去左边拿。", "zh",
  (t, _, m) => m === "live" && /杯|伸手|左边/.test(t));
await turn(habit, "merleau-ponty", "这在哲学里叫什么？", "zh",
  (t, s, m) => m === "live" && /身体图式|习惯/.test(t) && /杯|手|左边/.test(t)
    && s.some(r => r.section === "身体图式与习惯"));
await turn(habit, "merleau-ponty", "哪本书？", "zh",
  (t, _, m) => m === "local" && t.includes("知觉现象学") && t.includes("第三章"));

log.push("## 一次比较，两个出处");
const debate: Table = [];
await turn(debate, "lacan", "拉康的镜像阶段和波伏瓦的作为他者有什么区别？", "zh",
  (t, s, m) => m === "live" && /镜像|镜子/.test(t) && /他者/.test(t) && s.filter(r => r.license === "reading-guide").length === 2);
await turn(debate, "lacan", "这两个说法各出自哪本书？", "zh",
  (t, _, m) => m === "local" && t.includes("第二性") && t.includes("镜像阶段"));
if (process.argv[2]) await writeFile(process.argv[2], log.join("\n\n") + "\n");
console.log(failed, "checks need review");
process.exitCode = failed ? 1 : 0;
