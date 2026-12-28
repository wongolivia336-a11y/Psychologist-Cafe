// Synthetic conversations only. Exercise the production turn router, RAG and signed history.
// CAFE_LLAMA_PORT=<loopback port> or CAFE_BACKEND=embedded CAFE_GGUF=<pinned local weights>.
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { runTurn } from "../src/lib/ai/agent";
import { requestSchema, type ChatMessage, type StreamEvent } from "../src/lib/ai/contract";
import { tableHistory } from "../src/lib/ai/perspective";
import { provider } from "../src/lib/ai/provider";
import { PERSONAS } from "../src/lib/personas";

import { cases } from "./free-cases";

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
