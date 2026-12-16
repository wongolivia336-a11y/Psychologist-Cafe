import { afterEach, expect, it, vi } from "vitest";
import { createReceiver } from "./receiver";

function setup() {
  const tracks = [{ enabled: true, stop: vi.fn() }];
  const stream = { getAudioTracks: () => tracks, getTracks: () => tracks };
  const acquire = vi.fn(async () => stream);
  const close = vi.fn();
  const start = vi.fn();
  const abort = vi.fn();
  const engines: Recognition[] = [];
  class Recognition {
    constructor() { engines.push(this); }
    start = start;
    abort = abort;
    onresult!: (e: unknown) => void;
    onend!: () => void;
  }
  class Audio {
    state = "running";
    async resume() {}
    createMediaStreamSource() { return { connect: vi.fn() }; }
    createAnalyser() { return {}; }
    close = close;
  }
  vi.stubGlobal("navigator", { mediaDevices: { getUserMedia: acquire } });
  vi.stubGlobal("window", {
    AudioContext: Audio, SpeechRecognition: Recognition, setTimeout, clearTimeout,
  });
  vi.stubGlobal("AudioContext", Audio);
  vi.stubGlobal("location", { hostname: "cafe.example" });
  const words = vi.fn();
  const error = vi.fn();
  const receiver = createReceiver({ words, ready: () => receiver.listen(), loading: vi.fn(), error });
  return { receiver, engines, words, tracks, start, abort, acquire, error, close };
}
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("shuts down a late microphone grant after the user hung up", async () => {
  const { receiver, start, tracks, close } = setup();
  const pending = receiver.connect();
  receiver.close();
  await pending;
  expect(start).not.toHaveBeenCalled();
  expect(tracks[0].stop).toHaveBeenCalledOnce();
  expect(close).toHaveBeenCalledOnce();
});

it("ignores previous results, paused audio and late native restarts", async () => {
  vi.useFakeTimers();
  const { receiver, start, tracks, engines, words, abort } = setup();
  await receiver.connect();
  expect(start).toHaveBeenCalledWith(tracks[0]);
  const results = [
    { isFinal: true, 0: { transcript: "之前" } },
    { isFinal: true, 0: { transcript: "晚饭" } },
    { isFinal: false, 0: { transcript: "以后" } },
  ];
  engines[0].onresult({ results, resultIndex: 1 });
  expect(words.mock.calls).toEqual([["晚饭", true], ["以后", false]]);
  receiver.pause();
  expect(tracks[0].enabled).toBe(false);
  expect(abort).toHaveBeenCalledOnce();
  receiver.listen();
  expect(tracks[0].enabled).toBe(true);
  engines[0].onresult({ results, resultIndex: 0 });
  expect(words).toHaveBeenCalledTimes(2);
  engines[1].onend();
  receiver.close();
  vi.runAllTimers();
  expect(start).toHaveBeenCalledTimes(2);
  expect(tracks[0].stop).toHaveBeenCalledOnce();
});

it("surfaces permission denial without attempting speech recognition", async () => {
  const { receiver, acquire, error, start } = setup();
  acquire.mockRejectedValueOnce(new DOMException("", "NotAllowedError"));
  await receiver.connect();
  expect(error).toHaveBeenCalledExactlyOnceWith("请允许使用麦克风，再试一次。");
  expect(start).not.toHaveBeenCalled();
  receiver.close();
});
