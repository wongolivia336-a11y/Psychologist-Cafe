import { afterEach, expect, it, vi } from "vitest";
import { conversation } from "./useVoiceCall";
import { createReceiver } from "@/lib/voice/receiver";
import { createSpeaker } from "@/lib/voice/speaker";
import { isInterruption, monitorSpeech } from "@/lib/voice/interruption";

vi.mock("@/lib/voice/receiver", () => ({ createReceiver: vi.fn() }));
vi.mock("@/lib/voice/speaker", () => ({ createSpeaker: vi.fn() }));

afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("distinguishes speech from a loudspeaker repeating the current phrase", () => {
  expect(isInterruption("哪件事", false, "你想从哪件事说起？")).toBe(false);
  expect(isInterruption("你想从哪件事说起", true, "你想从哪件事说起？")).toBe(false);
  expect(isInterruption("我想说", false, "你想从哪件事说起？")).toBe(true);
  expect(isInterruption("stop", false, "Go on.")).toBe(true);
  expect(isInterruption("  ", true, "Go on.")).toBe(false);
});

it("ducks sustained speech, restores volume on silence and disposes the meter", () => {
  vi.useFakeTimers();
  vi.stubGlobal("window", globalThis);
  const duck = vi.fn();
  let level = .06;
  const stop = monitorSpeech({ fftSize: 32, getFloatTimeDomainData: b => { b.fill(level); } }, duck);
  vi.advanceTimersByTime(64);
  expect(duck).not.toHaveBeenCalled();
  vi.advanceTimersByTime(32);
  expect(duck).toHaveBeenLastCalledWith(true);
  level = 0;
  vi.advanceTimersByTime(210);
  expect(duck).toHaveBeenLastCalledWith(false);
  stop();
  expect(vi.getTimerCount()).toBe(0);
});

it("interrupts streamed speech and its lookahead, preserves the first words and drops stale text", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("window", globalThis);
  const pause = vi.fn(), listen = vi.fn(), stop = vi.fn();
  const play = vi.fn(async () => true);
  const pending: AbortSignal[] = [];
  vi.mocked(createReceiver).mockImplementation(events => ({
    listen, pause, close: vi.fn(),
    connect: async () => events.ready({} as AnalyserNode),
  }));
  vi.mocked(createSpeaker).mockReturnValue({
    prepare: async (_text, _voice, signal) => { pending.push(signal); return null; },
    play, wake: vi.fn(), close: vi.fn(), duck: vi.fn(), prime: vi.fn(),
  });
  const ask = vi.fn((_words: string, _spoken: boolean, _stream: (words: string) => void) => new Promise<boolean>(() => {}));
  const render = vi.fn();
  const call = conversation(false, "beauvoir", 0, render, ask, stop);
  await call.connect();
  await vi.advanceTimersByTimeAsync(1);
  const receiver = vi.mocked(createReceiver).mock.calls[0][0];
  play.mockImplementationOnce(async (...args: unknown[]) => {
    (args[3] as () => void)();
    return new Promise<boolean>(() => {});
  });
  receiver.words("为什么我总是看手机", true);
  await vi.advanceTimersByTimeAsync(230);
  const emit = ask.mock.calls[0][2];
  emit("你其实在等消息，");
  await vi.advanceTimersByTimeAsync(1);
  expect(play).toHaveBeenCalledTimes(2);
  emit("那自由呢？");
  expect(pause).not.toHaveBeenCalled();
  receiver.words("你其实在等消息", false);
  expect(stop).not.toHaveBeenCalled();
  receiver.words("等一下", false);
  expect(stop).toHaveBeenCalledOnce();
  expect(pending.slice(-2).every(s => s.aborted)).toBe(true);
  expect(render).toHaveBeenLastCalledWith(expect.objectContaining({ heard: "等一下", phase: "listening" }));
  emit("迟来的旧答案");
  receiver.words("等一下我换个问题", true);
  await vi.advanceTimersByTimeAsync(225);
  expect(ask.mock.calls[1][0]).toBe("等一下我换个问题");
  call.mute();
  receiver.words("继续", true);
  expect(stop).toHaveBeenCalledOnce();
  call.close();
  expect(stop).toHaveBeenCalledTimes(2);
});
