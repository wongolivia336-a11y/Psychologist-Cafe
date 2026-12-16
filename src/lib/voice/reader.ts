import { splitSpeech } from "./turn";

export function createReader(onPhrase: (words: string) => void, silent: () => void, drained: () => void) {
  const synth = window.speechSynthesis;
  let current: SpeechSynthesisUtterance | undefined;
  let tail = "", finished = false, closed = false, failed = !synth;
  let timeout: number | undefined;
  const queue: string[] = [];

  function pump() {
    if (closed || current) return;
    if (failed) queue.length = 0;
    const words = queue.shift();
    if (!words) {
      if (finished) {
        closed = true;
        drained();
      }
      return;
    }
    const line = current = new SpeechSynthesisUtterance(words);
    line.lang = "zh-CN";
    const chinese = synth.getVoices().find(v => /^zh[-_]CN/i.test(v.lang));
    if (chinese) line.voice = chinese;
    line.rate = 1.02;
    function next(error = false) {
      if (closed || current !== line) return;
      window.clearTimeout(timeout);
      current = undefined;
      if (error) {
        failed = true;
        synth.cancel();
        silent();
      }
      pump();
    }
    line.onend = () => next();
    line.onerror = () => next(true);
    onPhrase(words);
    timeout = window.setTimeout(() => next(true), Math.max(8000, words.length * 510));
    try { synth.speak(line); } catch { next(true); }
  }

  return {
    append(chunk: string, done = false) {
      if (closed) return;
      const split = splitSpeech(tail + chunk, done);
      queue.push(...split.phrases);
      tail = split.tail;
      finished = done;
      if (!synth && done) silent();
      pump();
    },
    stop() {
      closed = true;
      window.clearTimeout(timeout);
      if (current) synth.cancel();
    },
  };
}
