import { writeFile } from "node:fs/promises";
import { runTurn } from "../src/lib/ai/agent";
import { provider } from "../src/lib/ai/provider";
import type { TurnInput, Source } from "../src/lib/ai/contract";
import { getPersona } from "../src/lib/personas";
import { recallNotes, type Note } from "../src/lib/notes";

if (provider() !== "llama.cpp") throw Error("Set CAFE_LLAMA_PORT to the local model server.");
const subjects = [
  ["beauvoir", "I was the only woman in the meeting. Why was I asked for the female perspective while everyone else got to speak for themselves?", "Woman as Other", "sex"],
  ["husserl", "My whole class made the same mistake. If everyone reasons that way, why wouldn't it count as valid? Is that psychologism?", "Logic and psychologism", "Prolegomena"],
  ["lacan", "I keep a photograph where I look perfectly composed. It looks more like me than I feel. How odd is that?", "The mirror stage", "mirror"],
  ["merleau-ponty", "I moved the kettle on Sunday. Three days later my fingers still reached for the old spot before I even looked.", "Body schema and habit", "perception"],
  ["zizek", "I spent the weekend trying to relax and now I feel guilty for not having enough fun. How did that become work?", "The injunction to enjoy", "may"],
] as const;
const notes: Note[] = [{ id: "a", savedAt: 1, guest: "beauvoir", text: "我在青苔书店值周四的晚班。" }];
const report: string[] = ["# Salon · bilingual replay", "Model · " + (process.env.CAFE_EVAL_LABEL || "local llama.cpp"), "Synthetic free-form inputs. Each seat has its own continuous conversation. Raw responses from runTurn, with the model, reference and memory routes labelled. Checks cover route, language, top retrieval, citation and recalled facts. They do not measure literary style or factual correctness. Retrieved candidates appear below each turn. A star marks a source the reply attributed.\n"];
let failures = 0;
async function talk(id: string, heading: string) {
  const seat = getPersona(id)!;
  report.push("## " + heading);
  const messages: TurnInput["messages"] = [];
  return async (q: string, language: "zh" | "en", check: (a: string, mode: string, sources: Source[]) => boolean) => {
    const selected = recallNotes(notes, seat.id, q).map(n => n.text);
    messages.push({ role: "user", content: q });
    let answer = "", mode = "", receipt: string | undefined;
    let sources: Source[] = [];
    await runTurn(seat, { language, personaId: id, notes: selected, messages, showOpening: messages.length === 1 }, AbortSignal.timeout(56_000), e => {
      if (e.event === "text") answer += e.data.text;
      if (e.event === "sources") sources = e.data;
      if (e.event === "done") { mode = e.data.mode; receipt = e.data.receipt; }
    });
    messages.push({ role: "assistant", content: answer, receipt });
    const ok = check(answer, mode, sources);
    failures += Number(!ok);
    const status = [ok ? "pass" : "review", mode, ...sources.map(s => (s.used ? "*" : "") + s.section)].join(" · ");
    report.push("**" + q + "**", answer, "`" + status + "`");
    console.log(id, status, answer);
  };
}
for (const [id, scene, topic, key] of subjects) {
  const turn = await talk(id, getPersona(id)!.latin);
  await turn("周日我在沙发上躺到四点，给同事回消息时却说自己在忙。我又没欠他什么，干吗要编这个理由？", "zh", (a, mode) => mode === "live" && /[一-龥]/.test(a));
  for (const q of [scene, "Could you give me another example?"]) {
    await turn(q, "en", (a, mode, hits) => mode === "live" && !/[一-龥]/.test(a) && hits[0]?.section === topic && a.trim() !== q);
  }
  await turn("Which book is that from?", "en", (a, mode, hits) => mode !== "fallback" && hits.some(h => h.used && (h.id.includes("-work-" + key + "-") || h.section.includes(key))));
}
const memory = await talk("beauvoir", "Notebook and correction");
const recall = "What did I tell you about the bookstore?";
await memory(recall, "en", (a,m) => m === "memory" && a.includes("周四"));
await memory("Correction, my bookstore shift moved to Tuesday this month. Which evening should I keep free for work?", "en", (a,m) => m === "live" && /tuesday/i.test(a) && !/monday|wednesday|thursday|friday|saturday|sunday/i.test(a));
await memory(recall, "en", (a,m) => m === "memory" && a.includes("Tuesday") && !a.includes("周四"));
const other = await talk("lacan", "Different seat");
await other(recall, "en", (a,m) => m === "memory" && !a.includes("周四") && !a.includes("Tuesday"));
if (process.argv[2]) await writeFile(process.argv[2], report.join("\n\n") + "\n");
console.log(failures + " checks need review");
process.exitCode = failures ? 1 : 0;
