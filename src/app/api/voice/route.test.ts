import { afterEach, expect, it, vi } from "vitest";
import { POST } from "./route";

function speak(body: unknown) {
  return POST(new Request("http://localhost/api/voice", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  }));
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it("requests the selected local speaker and never caches the reply", async () => {
  vi.stubEnv("CAFE_TTS_PORT", "18338");
  const synth = vi.fn(async () => new Response("RIFF", { headers: { "content-type": "audio/wav" } }));
  vi.stubGlobal("fetch", synth);
  const response = await speak({ text: "我在听。", voice: "linen" });
  expect(synth).toHaveBeenCalledWith("http://127.0.0.1:18338/speak", expect.objectContaining({
    body: JSON.stringify({ text: "我在听。", sid: 180, speed: .92, model: "vits" }),
  }));
  expect(response.headers.get("cache-control")).toContain("no-store");
  expect(response.headers.get("content-type")).toBe("audio/wav");
  expect(await response.text()).toBe("RIFF");
});

it("keeps the model and port server-side and rejects unknown voices", async () => {
  vi.stubEnv("CAFE_TTS_PORT", "18338");
  const synth = vi.fn();
  vi.stubGlobal("fetch", synth);
  for (const data of [{ voice: "__proto__" }, { voice: "linen", sid: 18 }, { voice: "ink", text: "字".repeat(241) }]) {
    expect((await speak({ text: "试听", ...data })).status).toBe(400);
  }
  expect(synth).not.toHaveBeenCalled();
});

it("reports an absent engine to the device fallback", async () => {
  vi.stubEnv("CAFE_TTS_PORT", "");
  expect((await speak({ voice: "brass", text: "在吗？" })).status).toBe(503);
});
