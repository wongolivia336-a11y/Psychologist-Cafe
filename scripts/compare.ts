import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { performance } from "node:perf_hooks";
import { requestSchema } from "../src/lib/ai/contract";
import { jevConfig } from "../src/lib/ai/jev";
import { prepareReadings, withJev } from "../src/lib/ai/reading";
import { recallNotes } from "../src/lib/notes";
import { getPersona } from "../src/lib/personas";
import { parseLabel } from "../src/lib/rag/sections";

interface Example { q: string; sections: string[] }
interface Scholarly { kind: string; q: string; gold: {unit: string; from: number; to: number}[] }
interface MemorySet { notes: string[]; queries: { q: string; expected: string[] }[] }
type Snapshot = { revision: string; sources: Record<string, string[]>; memory: Record<string, string[]> };
async function read<T>(name: string): Promise<T> {
  return JSON.parse(await readFile(new URL("../eval/" + name + ".json", import.meta.url), "utf8"));
}

const verbose = process.argv.includes("--verbose");
const live = process.argv.includes("--jev");
if (live) assert(jevConfig(), "No TypeSafe or Gateway credential. No Jev result recorded.");
const groups = {
  dev: await read<Example[]>("free-input"),
  holdout: await read<Example[]>("holdout"),
  originals: (await read<{ queries: Scholarly[] }>("husserl-gold")).queries.filter(row => row.kind === "concept"),
};
const baseline = await read<Snapshot>("baseline");
const memory = await read<MemorySet>("memory");

function correct(row: Scholarly | Example, sections: string[]) {
  if ("sections" in row) return row.sections.length ? row.sections.includes(sections[0]) : !sections.length;
  return sections.some(s => {
    const label = parseLabel(s);
    return label && row.gold.some(g => label.unit === g.unit && label.section >= g.from && label.section <= g.to);
  });
}
function distribution(times: number[]) {
  times.sort((a, b) => a - b);
  const percentile = (p: number) => Math.round(times[Math.ceil(p * times.length) - 1]);
  return { medianMs: percentile(0.5), p95Ms: percentile(0.95) };
}

const guest = getPersona("all")!;
const results = [];
const times: number[] = [];
const jevTimes: number[] = [];
let inputTokens = 0, outputTokens = 0, encoded = 0;
const models = new Set<string>();
for (const [group, items] of Object.entries(groups)) {
  let before = 0, local = 0, jev = 0;
  for (const item of items) {
    const { q } = item;
    const input = requestSchema.parse({ messages: [{ role: "user", content: q }] });
    const signal = AbortSignal.timeout(25_000);
    const started = performance.now();
    // Disable Voyage in every arm. The optional BGE encoder runs on this machine.
    const plan = await prepareReadings(guest, input, signal, true);
    times.push(performance.now() - started);
    if (plan.encoded) encoded++;
    const actual = plan.local.map(r => r.section);
    const snapshot = baseline.sources[q];
    assert(snapshot, "Missing baseline: " + q);
    before += Number(correct(item, snapshot));
    local += Number(correct(item, actual));
    let reranked: string[] | undefined;
    if (live) {
      // Never count a timeout, provider error or fallback as a live ranking.
      const trial = await withJev(plan, signal, 15_000);
      models.add(trial.model);
      jevTimes.push(trial.elapsedMs);
      inputTokens += trial.usage?.input_tokens ?? 0;
      outputTokens += trial.usage?.output_tokens ?? 0;
      reranked = trial.sources.map(h => h.section);
      jev += Number(correct(item, reranked));
    }
    if (verbose) console.log(JSON.stringify({ group, q, actual, reranked, ok: correct(item, actual) }));
  }
  results.push({ group, n: items.length, before, local, jev: live ? jev : null });
}

const book = memory.notes.map((text, savedAt) => ({ guest: guest.id, id: String(savedAt), text, savedAt }));
let before = 0, local = 0;
for (const { q, expected } of memory.queries) {
  const actual = recallNotes(book, guest.id, q).map(n => n.text);
  const same = (strings: string[]) => JSON.stringify(strings) === JSON.stringify(expected);
  before += Number(same(baseline.memory[q]));
  local += Number(same(actual));
  if (verbose) console.log(JSON.stringify({ group: "memory", q, actual, ok: same(actual) }));
}
results.push({ group: "memory", n: memory.queries.length, before, local, jev: null });
console.log(JSON.stringify({ baseline: baseline.revision, results, encoded, ...distribution(times),
  jev: live ? { models: [...models], calls: jevTimes.length, inputTokens, outputTokens,
    ...distribution(jevTimes) } : null }));
