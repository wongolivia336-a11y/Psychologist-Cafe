import { randomInt } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { PERSONAS } from "../src/lib/personas";
import { runTurn } from "../src/lib/ai/agent";
import { provider } from "../src/lib/ai/provider";
import type { ChatMessage } from "../src/lib/ai/contract";

if (provider() !== "llama.cpp") throw new Error("Point CAFE_LLAMA_PORT at a local model.");
process.env.CAFE_RANKER = "local";
delete process.env.VOYAGE_API_KEY;
const folder = process.argv[2] || ".audit/blind";
await mkdir(folder, { recursive: true });
const scenes = [
  ["zh", "午休还剩十二分钟。我明明说好不看工作群，手指又点了进去。是我不会休息吗？",
    "可我是在等同事确认能不能替我接班。她不回，我走不开。你还这么想吗？"],
  ["en", "I recorded six versions of a voice note that just says ‘whatever works for you’. Why am I making this so hard?",
    "I really am fine with either time. I just noticed how different I sound on the recording. Would that change your answer?"],
] as const;

const mask = (s: string) => s.replace(/(?:埃德蒙德·)?胡塞尔|(?:雅克·)?拉康|(?:西蒙娜·德·)?波伏瓦|(?:莫里斯·)?梅洛[-· ]?庞蒂|(?:斯拉沃热·)?齐泽克|(?:Simone de )?Beauvoir|(?:Jacques )?Lacan|(?:Slavoj )?[ZŽ]i[zž]ek|(?:Edmund )?Husserl|(?:Maurice )?Merleau[- ]Ponty/gi, "○");
const key: Record<string, string> = {};
const deck: string[] = [];
let n = 0;
for (const [language, first, second] of scenes) {
  const group = [];
  for (const guest of PERSONAS) {
    const messages: ChatMessage[] = [];
    const answers: string[] = [];
    for (const content of [first, second]) {
      messages.push({ role: "user", content });
      let text = "", receipt: string | undefined, live = false;
      await runTurn(guest, { language, messages, personaId: guest.id, notes: [] },
        AbortSignal.timeout(58000), event => {
          if (event.event === "text") text += event.data.text;
          if (event.event === "done") {
            live = event.data.mode === "live";
            receipt = event.data.receipt;
          }
        });
      if (!live || !text.trim()) throw Error("Incomplete live conversation");
      messages.push({ role: "assistant", content: text, receipt });
      answers.push(mask(text));
    }
    group.push({ guest: guest.id, answers });
  }
  deck.push("## " + first, second);
  while (group.length) {
    const [entry] = group.splice(randomInt(group.length), 1);
    const label = String.fromCharCode(65 + n++);
    key[label] = entry.guest;
    deck.push("### " + label, ...entry.answers);
  }
  console.log(language + " · 5 × 2 live");
}
await writeFile(join(folder, "deck.md"), deck.join("\n\n") + "\n");
await writeFile(join(folder, "key.json"), JSON.stringify(key, null, 2) + "\n");
