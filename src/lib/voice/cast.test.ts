import { afterEach, expect, it, vi } from "vitest";
import { guests } from "../guests";
import { availableVoices, greetingFor, preferredVoice, rememberVoice, voices } from "./voices";
import { splitSpeech } from "./turn";
import { createSpeaker } from "./speaker";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it("uses five different Mandarin voices only in the local cast, with one greeting per call", () => {
  vi.stubEnv("NEXT_PUBLIC_CAFE_CAST", "1");
  const defaults = guests.map(g => preferredVoice(g.id));
  expect(new Set(defaults).size).toBe(5);
  for (const id of defaults) {
    expect(voices[id].model).toBe("zipvoice");
    expect(availableVoices(false)).toContain(id);
    expect(availableVoices(true)).not.toContain(id);
    expect(splitSpeech(greetingFor(id), true).phrases).toEqual([greetingFor(id)]);
  }
  const store = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: store.get.bind(store), setItem: store.set.bind(store) });
  rememberVoice("lacan", "maurice");
  expect(preferredVoice("lacan")).toBe("maurice");
  vi.stubEnv("NEXT_PUBLIC_CAFE_CAST", "");
  expect(preferredVoice("lacan")).toBe("cedar");
  expect(availableVoices(false).some(id => defaults.includes(id))).toBe(false);
});

it("uses static greetings and warms both hosted engines once per active call", async () => {
  vi.stubEnv("NEXT_PUBLIC_CAFE_HOSTED_VOICE", "1");
  vi.stubGlobal("window", {});
  vi.stubGlobal("AudioContext", class {
    createAnalyser() { return { connect: vi.fn() }; }
    async decodeAudioData() { return { duration: 1, getChannelData: () => [.1] }; }
  });
  const request = vi.fn(async () => new Response("data"));
  vi.stubGlobal("fetch", request);
  const speaker = createSpeaker();
  const signal = new AbortController().signal;
  await speaker.prepare(greetingFor("edmund"), "edmund", signal);
  expect(request).toHaveBeenCalledOnce();
  expect(request).toHaveBeenCalledWith("/audio/welcome-edmund.mp3", expect.anything());
  speaker.prime("edmund");
  speaker.prime("edmund");
  await speaker.prepare("今天天气真好。", "edmund", signal);
  expect(request).toHaveBeenCalledTimes(4);
  for (const path of ["/api/chat", "/api/mandarin"]) {
    expect(request).toHaveBeenCalledWith(path, expect.objectContaining({ body: '{"warm":true}' }));
  }
  expect(request).toHaveBeenLastCalledWith("/api/mandarin", expect.objectContaining({
    body: JSON.stringify({ voice: "edmund", text: "今天天气真好。" }),
  }));
});

it("returns to the selected voice after one failed phrase without starting a new call", async () => {
  vi.stubEnv("NEXT_PUBLIC_CAFE_HOSTED_VOICE", "");
  const decoded = { duration: 2, getChannelData: () => new Float32Array([.1]) };
  vi.stubGlobal("window", {});
  vi.stubGlobal("AudioContext", class {
    createAnalyser() { return { connect: vi.fn() }; }
    async decodeAudioData() { return decoded; }
  });
  const request = vi.fn().mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(new Response("data"));
  vi.stubGlobal("fetch", request);
  const speaker = createSpeaker();
  const signal = new AbortController().signal;
  expect(await speaker.prepare(greetingFor("camille"), "camille", signal)).toBeNull();
  expect(await speaker.prepare("你说呢？", "camille", signal)).toBe(decoded);
  expect(request.mock.calls.map(([endpoint]) => endpoint)).toEqual(["/api/voice", "/api/voice"]);
});
