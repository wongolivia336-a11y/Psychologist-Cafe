// Offline analysis only. These markers never reach the model or the application.
import { readFileSync } from "node:fs";
import { cases } from "./free-cases";
import { PERSONAS } from "../src/lib/personas";
import { costCny, deepSeekUsage, flash, peakTime, pro, type DeepSeekModel } from "../src/lib/ai/deepseek";
import type { Charge } from "./deepseek-budget";

const markers = [
  /扫地机|机器人/, /外婆|午餐|舅舅/, /耳机|脚底|脚下|震动|振动/, /奖金|只有你|只有我|自己看|你自己在看/,
  /剪|买来|买的/, /停电|笑/, /原谅/, /第三|顶班|换班|夜班/, /老客|店员|称呼/, /新机主|道歉|抱歉|新主人/,
  /裁|截掉|开头/, /四十|40|晚点|同行/, /爸爸|父亲|手抄/, /三周|3周/, /inherit|brother|family|sibling|shop/i,
];
const hard = [1, 11, 14];
type Row = {
  case: number; guest: string; round: number; content: string; answer: string;
  mode: string; provider: string; ms: number; firstMs?: number; charge?: Charge;
};
const quantile = (numbers: number[], q: number) =>
  numbers.sort((a, b) => a - b)[Math.ceil(numbers.length * q) - 1];

function read(path: string, model?: DeepSeekModel) {
  const rows: Row[] = readFileSync(path, "utf8").trim().split("\n").map(s => JSON.parse(s));
  const expected = model === pro ? hard : cases.map((_, i) => i + 1);
  const keys = new Set(expected.flatMap(c => PERSONAS.flatMap(g => [1, 2, 3].map(n => [c, g.id, n].join("/")))));
  for (const row of rows) {
    const key = [row.case, row.guest, row.round].join("/");
    if (!keys.delete(key) || row.content !== cases[row.case - 1][row.round - 1]
      || row.mode !== "live" || !row.answer.trim()) throw Error("Invalid turn " + key);
    if (!model) {
      if (row.provider !== "llama.cpp" || row.charge) throw Error("Expected local baseline");
      continue;
    }
    if (row.provider !== "deepseek" || row.charge?.model !== model || row.charge.reported !== model)
      throw Error("Wrong provider/model for " + key);
    const charge = row.charge;
    const expectedCny = costCny(model, deepSeekUsage.parse(charge.usage), peakTime(new Date(charge.at)));
    if (Math.abs(charge.cny - expectedCny) > 1e-9) throw Error("Check recorded cost " + key);
  }
  if (keys.size) throw Error("Missing " + keys.size + " turns");
  return rows;
}

function summarize(rows: Row[]) {
  const sum = (fn: (c: Charge) => number) => rows.reduce((n, r) => n + (r.charge ? fn(r.charge) : 0), 0);
  const third = rows.filter(r => r.round === 3);
  const mentions = third.filter(r => markers[r.case - 1].test(r.answer));
  const chinese = rows.filter(r => cases[r.case - 1][0].match(/[\u4e00-\u9fff]/));
  const ms = rows.map(r => r.ms);
  return {
    replies: rows.length, conversations: third.length, thirdTurnMentions: mentions.length,
    chineseReplies: chinese.length, mentionsOfMotive: chinese.filter(r => r.answer.includes("动机")).length,
    medianMs: quantile(ms, .5), p95Ms: quantile(ms, .95),
    medianFirstMs: quantile(rows.flatMap(r => r.firstMs == null ? [] : [r.firstMs]), .5),
    hits: sum(c => c.usage.prompt_cache_hit_tokens), misses: sum(c => c.usage.prompt_cache_miss_tokens),
    generated: sum(c => c.usage.completion_tokens), cny: +sum(c => c.cny).toFixed(8),
    peakCny: +sum(c => c.peakCny).toFixed(8),
  };
}

const [local, prefix] = process.argv.slice(2);
if (!local || !prefix) throw Error("Pass a local baseline JSONL and the experiment file prefix");
const models: (DeepSeekModel | undefined)[] = [undefined, flash];
if (process.argv.includes("--pro")) models.push(pro);
for (const model of models) {
  const rows = read(model ? prefix + "-" + model + ".jsonl" : local, model);
  console.log(JSON.stringify({
    model: model ?? "llama.cpp", all: summarize(rows), paired: summarize(rows.filter(r => hard.includes(r.case))),
  }));
}
