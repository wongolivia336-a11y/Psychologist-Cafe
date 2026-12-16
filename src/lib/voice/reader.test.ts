import { afterEach, expect, it, vi } from "vitest";
import { createReader } from "./reader";
import { createSpeaker } from "./speaker";

afterEach(() => vi.unstubAllGlobals());

function device() {
  const spoken: SpeechSynthesisUtterance[] = [];
  const synth = { speak: (u: SpeechSynthesisUtterance) => spoken.push(u), getVoices: () => [], cancel: vi.fn() };
  vi.stubGlobal("window", {
    speechSynthesis: synth, setTimeout, clearTimeout,
    SpeechSynthesisUtterance: class { constructor(public text: string) {} },
  });
  vi.stubGlobal("SpeechSynthesisUtterance", window.SpeechSynthesisUtterance);
  return { synth, spoken };
}

it("falls back to device speech and rejects a silent end without a start", async () => {
  const { spoken } = device();
  const silent = vi.fn(), phrase = vi.fn(), drained = vi.fn();
  const reader = createReader(createSpeaker(), "cedar", phrase, silent, drained);
  reader.append("晚安。", true);
  await vi.waitFor(() => expect(spoken).toHaveLength(1));
  spoken[0].onend!(new Event("end") as SpeechSynthesisEvent);
  await vi.waitFor(() => expect(drained).toHaveBeenCalledOnce());
  expect(silent).toHaveBeenCalledOnce();
  expect(phrase).not.toHaveBeenCalled();
});

it("reads phrases in order and cancels the active voice on interruption", async () => {
  const { spoken, synth } = device();
  const drained = vi.fn();
  const reader = createReader(createSpeaker(), "iris", vi.fn(), vi.fn(), drained);
  reader.append("一。二");
  reader.append("。三", true);
  await vi.waitFor(() => expect(spoken.map(u => u.text)).toEqual(["一。"]));
  spoken[0].onstart!(new Event("start") as SpeechSynthesisEvent);
  spoken[0].onend!(new Event("end") as SpeechSynthesisEvent);
  await vi.waitFor(() => expect(spoken.map(u => u.text)).toEqual(["一。", "二。"]));
  reader.stop();
  expect(spoken[1].onend).toBeNull();
  expect(synth.cancel).toHaveBeenCalledOnce();
  expect(drained).not.toHaveBeenCalled();
});

it("waits for decoded sound and preloads just one future sentence", async () => {
  const phrase = vi.fn(), drained = vi.fn();
  const clips: { end: () => void }[] = [];
  const audio = {
    prepare: vi.fn(async () => ({} as AudioBuffer)),
    play: vi.fn((_clip, _text, _signal, start) => new Promise<boolean>(resolve => {
      start();
      clips.push({ end: () => resolve(true) });
    })),
    close: vi.fn(), wake: vi.fn(),
  };
  const reader = createReader(audio, "linen", phrase, vi.fn(), drained);
  reader.append("听到了。今天过得怎么样？慢慢说。", true);
  expect(phrase).not.toHaveBeenCalled();
  await vi.waitFor(() => expect(phrase).toHaveBeenCalledOnce());
  expect(audio.prepare).toHaveBeenCalledTimes(2);
  clips[0].end();
  await vi.waitFor(() => expect(phrase).toHaveBeenCalledTimes(2));
  expect(audio.prepare).toHaveBeenCalledTimes(3);
  reader.stop();
  clips[1].end();
  await Promise.resolve();
  expect(audio.play).toHaveBeenCalledTimes(2);
  expect(drained).not.toHaveBeenCalled();
});
