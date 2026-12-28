import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/chat/route";
import { Budget } from "../../../scripts/deepseek-budget";
import { PERSONAS } from "../personas";
import { _setStore, checkLimit } from "../ratelimit";
import { composeChat } from "./chat-completions";
import { requestSchema } from "./contract";
import { costCny, deepSeekModel, deepSeekUsage, flash, maxOutput, peakTime, pro } from "./deepseek";
import { provider } from "./provider";

const usage = { prompt_tokens: 300, prompt_cache_hit_tokens: 100, prompt_cache_miss_tokens: 200, completion_tokens: 50 };
const secret = "mock-only-upstream-test-key".repeat(2);
const token = "private-request-token-for-tests".repeat(2);
const input = requestSchema.parse({ personaId: PERSONAS[0].id, language: "zh",
  messages: [{ role: "user", content: "我在等车的时候听到雨声。" }] });

function request(bearer?: string) {
  return new NextRequest("http://localhost/api/chat", {
    method: "POST", body: JSON.stringify(input), headers: bearer ? { Authorization: "Bearer " + bearer } : {},
  });
}

describe("DeepSeek private access", () => {
  beforeEach(() => {
    vi.stubEnv("CAFE_BACKEND", "deepseek");
    vi.stubEnv("CAFE_DEEPSEEK_MODEL", "");
    vi.stubEnv("DEEPSEEK_API_KEY", secret);
    vi.stubEnv("CAFE_DEEPSEEK_ACCESS_TOKEN", token);
    vi.stubEnv("VERCEL", "");
    vi.stubGlobal("fetch", vi.fn());
  });
  afterEach(() => {
    _setStore(null);
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("never opts in using a leftover API key", () => {
    expect(provider()).toBe("deepseek");
    vi.stubEnv("CAFE_BACKEND", "");
    expect(provider()).not.toBe("deepseek");
    vi.stubEnv("CAFE_BACKEND", "deepseek");
    vi.stubEnv("DEEPSEEK_API_KEY", " ");
    expect(provider()).toBeUndefined();
  });

  it("rejects public requests, upstream key reuse and missing private configuration", async () => {
    for (const bearer of [undefined, secret, "x".repeat(token.length)]) {
      expect((await POST(request(bearer))).status).toBe(403);
    }
    for (const bad of ["", "short", secret]) {
      vi.stubEnv("CAFE_DEEPSEEK_ACCESS_TOKEN", bad);
      expect((await POST(request(bad))).status).toBe(403);
    }
    expect(fetch).not.toHaveBeenCalled();
  });

  it("blocks an authorized request on store failure or missing shared production counters", async () => {
    _setStore({ incr: async () => { throw Error("offline"); } });
    expect((await POST(request(token))).status).toBe(429);
    _setStore(null);
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
    expect((await POST(request(token))).status).toBe(429);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("limits both single addresses and all visitors together", async () => {
    const counts = new Map<string, number>();
    _setStore({ incr: async key => {
      const n = (counts.get(key) ?? 0) + 1;
      counts.set(key, n);
      return n;
    } });
    const when = new Date("2026-12-28T10:05Z");
    const hit = (id: string) => checkLimit("deepseek", id, when);
    for (let n = 0; n < 6; n++) expect((await hit("same")).ok).toBe(true);
    expect(await hit("same")).toMatchObject({ ok: false, reason: "ip" });
    for (let n = 6; n < 50; n++) expect((await hit(String(n))).ok).toBe(true);
    expect(await hit("different")).toMatchObject({ ok: false, reason: "budget" });
  });

  it("streams text with a fixed endpoint, model allowlist and separate usage frame", async () => {
    vi.stubEnv("CAFE_DEEPSEEK_MODEL", "unlisted");
    expect(deepSeekModel()).toBe(flash);
    vi.stubEnv("CAFE_DEEPSEEK_MODEL", pro);
    const frames = [{ choices: [{ delta: { content: "下雨了。" }, finish_reason: "stop" }] },
      { choices: [], usage, model: pro }];
    vi.mocked(fetch).mockResolvedValue(new Response(frames.map(x => "data: " + JSON.stringify(x) + "\n\n").join("") + "data: [DONE]\n\n"));
    const reserve = vi.fn(), settle = vi.fn(), push = vi.fn();
    await composeChat("deepseek", PERSONAS[0], input, [], false, new AbortController().signal, push, { reserve, settle });
    const [url, init] = vi.mocked(fetch).mock.calls[0];
    expect(url).toBe("https://api.deepseek.com/chat/completions");
    expect(init?.redirect).toBe("error");
    expect(new Headers(init?.headers).get("authorization")).toBe("Bearer " + secret);
    expect(String(init?.body)).not.toContain(secret);
    expect(JSON.parse(String(init?.body))).toMatchObject({ model: pro, thinking: { type: "disabled" }, stream: true, max_tokens: maxOutput });
    expect(reserve).toHaveBeenCalledWith(pro, Buffer.byteLength(String(init?.body)), maxOutput);
    expect(settle).toHaveBeenCalledWith(pro, usage, pro);
    expect(push.mock.calls.flat().join("")).toBe("下雨了。");
  });

  it("does not retry paid calls or expose a provider error body", async () => {
    vi.mocked(fetch).mockResolvedValue(new Response(secret, { status: 401 }));
    await expect(composeChat("deepseek", PERSONAS[0], input, [], false, new AbortController().signal, vi.fn()))
      .rejects.toThrow(/^HTTP 401 unclassified$/);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("prices cached, uncached and generated tokens separately", () => {
    expect(costCny(flash, usage, false)).toBeCloseTo(0.000402, 9);
    expect(costCny(pro, usage, true)).toBeCloseTo(0.00318, 9);
    expect(deepSeekUsage.safeParse({ ...usage, prompt_tokens: 299 }).success).toBe(false);
    expect(["01", "04", "06", "10"].map(h => peakTime(new Date("2026-12-28T" + h + ":00Z"))))
      .toEqual([true, false, true, false]);
    expect(peakTime(new Date("2026-12-27T01:00Z"))).toBe(false);
  });

  it("keeps pending and settled bookings across restarts, including a lost response", () => {
    const dir = mkdtempSync(join(tmpdir(), "cafe-budget-"));
    try {
      const journal = join(dir, "ledger.jsonl");
      const b = new Budget(0.01, journal);
      const a = b.forTurn("a", vi.fn());
      a.reserve(flash, 1000, 384);
      a.settle!(flash, usage, flash);
      b.forTurn("b", vi.fn()).reserve(flash, 1000, 384);
      const restart = new Budget(0.01, journal);
      expect(restart.committed).toBeCloseTo(b.committed, 9);
      for (const id of ["a", "b"]) {
        expect(() => restart.forTurn(id, vi.fn()).reserve(flash, 1, 1)).toThrow(/Already/);
      }
      expect(() => restart.forTurn("c", vi.fn()).reserve(flash, 1000, 384)).toThrow(/budget/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
