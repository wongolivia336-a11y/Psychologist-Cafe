import { splitSpeech } from "./turn";
import type { Speaker, Clip } from "./speaker";
import { greetingFor, type Voice } from "./voices";

// One current phrase, one look-ahead. A new turn never inherits an old clip.
export function createReader(
  output: Pick<Speaker, "prepare" | "play">, voice: Voice, onPhrase: (words: string, meter?: AnalyserNode) => void,
  silent: () => void, drained: () => void,
) {
  const controller = new AbortController();
  const { signal } = controller;
  const queue: string[] = [];
  let tail = "", first = true, finished = false, playing = false, failed = false;
  let upcoming: Promise<Clip> | undefined;

  function preload() {
    if (!upcoming && queue.length) upcoming = output.prepare(queue[0], voice, signal);
  }

  async function pump() {
    if (signal.aborted || failed) return;
    preload();
    if (playing) return;
    playing = true;
    while (queue.length) {
      const buffer = await upcoming;
      if (signal.aborted) return;
      const words = queue.shift()!;
      upcoming = undefined;
      preload();
      const ok = await output.play(buffer ?? null, words, signal, meter => {
        if (!signal.aborted) onPhrase(words, meter);
      });
      if (signal.aborted) return;
      if (!ok) {
        failed = true;
        silent();
        break;
      }
    }
    playing = false;
    if (finished) drained();
  }

  return {
    append(chunk: string, done = false) {
      if (signal.aborted || finished) return;
      finished = done;
      if (failed) {
        if (done) drained();
        return;
      }
      const split = first && done && !tail && chunk === greetingFor(voice)
        ? { phrases: [chunk], tail: "" } : splitSpeech(tail + chunk, done, first);
      if (split.phrases.length) first = false;
      queue.push(...split.phrases);
      tail = split.tail;
      void pump();
    },
    stop: () => controller.abort(),
  };
}
