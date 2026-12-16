import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runTurn } from "../src/lib/ai/agent";
import { requestSchema, type StreamEvent } from "../src/lib/ai/contract";
import { getPersona } from "../src/lib/personas";
import { findBanned } from "../src/lib/safety";
import { recallNotes } from "../src/lib/notes";
import { provider } from "../src/lib/ai/provider";

type Scenario = {
  guest: string; input: string; mode: "reply" | "memory" | "quiet" | "crisis";
  section?: string; shelf?: string; note?: string;
};

const live = process.argv.includes("--live");
if (live) {
  assert(provider(), "Live replay requires ANTHROPIC_API_KEY or CAFE_LLAMA_PORT.");
} else {
  delete process.env.CAFE_LLAMA_PORT;
  process.env.CAFE_RANKER = "local";
  delete process.env.ANTHROPIC_API_KEY;
  delete process.env.VOYAGE_API_KEY;
}

async function replay(test: Scenario) {
  const guest = getPersona(test.guest);
  assert(guest);
  const saved = test.note ? [{ id: "sample", guest: guest.id, text: test.note, savedAt: 0 }] : [];
  const notes = recallNotes(saved, guest.id, test.input).map(n => n.text);
  if (test.note) assert.deepEqual(notes, [test.note]);

  const input = requestSchema.parse({ personaId: guest.id, notes, messages: [{ role: "user", content: test.input }] });
  const frames: StreamEvent[] = [];
  const start = performance.now();
  let first = 0;
  await runTurn(guest, input, AbortSignal.timeout(45_000), frame => {
    if (!first && frame.event === "text") first = performance.now() - start;
    frames.push(frame);
  });
  const text = frames.filter(f => f.event === "text").map(f => f.data.text).join("");
  const sources = frames.find(f => f.event === "sources")?.data ?? [];
  const mode = frames.find(f => f.event === "done")?.data.mode;

  assert.equal(mode, test.mode === "reply" ? (live ? "live" : "local") : test.mode);
  assert(text.trim());
  assert(sources.every(s => guest.corpus.some(id => s.id.startsWith(id + "-"))));
  if (test.mode !== "reply") assert.equal(sources.length, 0);
  if (test.mode !== "crisis") assert.deepEqual(findBanned(text), []);
  if (test.section) assert.equal(sources[0]?.section, test.section);
  if (test.shelf) assert(sources.some(source => source.license === test.shelf));

  return {
    guest: guest.id, mode, firstTextMs: Math.round(first), totalMs: Math.round(performance.now() - start),
    sections: sources.map(s => s.section), cited: sources.filter(s => s.used).map(s => s.id),
    notes: notes.length, ...(test.mode === "reply" ? { text } : {}),
  };
}

const tests = JSON.parse(await readFile(new URL("../eval/turns.json", import.meta.url), "utf8")) as Scenario[];
for (const test of tests) {
  try {
    console.log(JSON.stringify(await replay(test)));
  } catch (error) {
    console.error("Replay failed", test.guest, error instanceof assert.AssertionError ? error.message : (error as Error).name);
    process.exitCode = 1;
  }
}
