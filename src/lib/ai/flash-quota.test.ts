import { NextRequest } from "next/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { get, put, BlobPreconditionFailedError } from "@vercel/blob";
import { POST } from "@/app/api/chat/route";
import { cookie, flashQuota } from "./flash-quota";
import { deepSeekModel, flash, pro } from "./deepseek";
import { PERSONAS } from "../personas";
import { dialogueFrame } from "../prompt";
import { requestSchema } from "./contract";

vi.mock("@vercel/blob", () => ({
  get: vi.fn(), put: vi.fn(), BlobPreconditionFailedError: class extends Error {},
}));
let data: string | undefined;
let version = 0;
let now = Date.parse("2026-12-28T11:00:00Z");
const question = "邻居借了我的伞，今天却给我寄来一张明信片。";
function req(ip = "203.0.113.12", visit = "", message = question, origin = "https://cafe.test") {
  return new NextRequest("https://cafe.test/api/chat", {
    method: "POST", body: JSON.stringify({ personaId: "lacan", language: "zh", messages: [{ role: "user", content: message }] }),
    headers: { host: "cafe.test", origin, "x-vercel-forwarded-for": ip, "x-forwarded-for": "192.0.2.123",
      cookie: visit, "content-type": "application/json" },
  });
}
async function reserve(ip?: string, visit?: string, bytes = 1000) {
  const headers = new Headers();
  await flashQuota(req(ip, visit), headers).reserve(flash, bytes, 384);
  return headers.get("set-cookie")?.split(";")[0];
}

beforeEach(() => {
  data = undefined;
  version = 0;
  now = Date.parse("2026-12-28T11:00:00Z");
  vi.spyOn(Date, "now").mockImplementation(() => now);
  vi.stubEnv("CAFE_BACKEND", "deepseek-flash");
  vi.stubEnv("CAFE_DEEPSEEK_MODEL", pro);
  vi.stubEnv("DEEPSEEK_API_KEY", "test-provider-only");
  vi.stubEnv("CAFE_RECEIPT_SECRET", "test-counter-only");
  vi.stubEnv("BLOB_READ_WRITE_TOKEN", "test-blob-only");
  vi.stubEnv("CAFE_RANKER", "local");
  vi.stubEnv("VOYAGE_API_KEY", "");
  vi.stubGlobal("fetch", vi.fn(async () => new Response(
    'data: {"choices":[{"delta":{"content":"这句话寄给了谁？"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n')));
  vi.mocked(get).mockImplementation(async (_path, options) => {
    expect(options).toMatchObject({ useCache: false, access: "private" });
    return data === undefined ? null : { stream: new Response(data).body, statusCode: 200, blob: { etag: String(version) } } as never;
  });
  vi.mocked(put).mockImplementation(async (_path, value, opts) => {
    if ((data && opts.ifMatch !== String(version)) || (!data && opts.allowOverwrite !== false))
      throw new BlobPreconditionFailedError();
    data = String(value);
    version++;
    return {} as never;
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it("keeps the embedded backend when staging without a key", async () => {
  vi.stubEnv("DEEPSEEK_API_KEY", "");
  const { provider } = await import("./provider");
  expect(provider()).toBe("embedded");
  expect(fetch).not.toHaveBeenCalled();
});

it("streams Flash only and keeps secrets, IP and plaintext out of responses and ledger", async () => {
  expect(deepSeekModel()).toBe(flash);
  const res = await POST(req());
  expect(res.status).toBe(200);
  expect(res.headers.get("set-cookie")).toContain(cookie);
  expect(res.headers.get("set-cookie")).toContain("HttpOnly; SameSite=Lax; Secure");
  const text = await res.text();
  expect(text).toContain('"provider":"deepseek"');
  expect(text).toContain('"mode":"live"');
  expect(text + data).not.toMatch(/test-(provider|counter|blob)-only|203\.0\.113/);
  expect(data).not.toContain(question);
  expect(JSON.parse(data!).calls).toBe(1);
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(vi.mocked(put).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(fetch).mock.invocationCallOrder[0]);
});
it("blocks cross-site requests and does not charge local or quiet replies", async () => {
  expect((await POST(req(undefined, "", question, "https://another.test"))).status).toBe(403);
  for (const content of ["那句话有出处吗？", "不想说话"]) {
    const res = await POST(req(undefined, "", content));
    expect(res.status).toBe(200);
    await res.text();
  }
  expect(put).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
});
it("retains the browser limit across networks, then resets at Beijing midnight", async () => {
  const visit = await reserve();
  for (let i = 1; i < 10; i++) await reserve("192.0.2." + i, visit);
  const res = await POST(req("192.0.2.20", visit));
  expect(res.status).toBe(429);
  expect((await res.json()).reason).toBe("daily");
  expect(res.headers.get("retry-after")).toBe(String(5 * 3600));
  expect(fetch).not.toHaveBeenCalled();
  now += 5 * 3600_000;
  expect(await reserve(undefined, visit)).toContain(cookie);
  expect(JSON.parse(data!).calls).toBe(1);
});
it("limits cookie churn and bursts on the trusted network header", async () => {
  for (let i = 0; i < 18; i++) {
    if (i === 5) await expect(reserve()).rejects.toMatchObject({ reason: "busy" });
    if (i % 5 === 0) now += 61_000;
    await reserve(undefined, cookie + "=forged");
  }
  await expect(reserve()).rejects.toMatchObject({ reason: "network" });
});
it("serializes competing instances for the last daily slot", async () => {
  for (let i = 1; i < 50; i++) await reserve("192.0.2." + i);
  const r = await Promise.allSettled([reserve("192.0.2.61"), reserve("192.0.2.62")]);
  expect(r.filter(x => x.status === "fulfilled")).toHaveLength(1);
  expect(JSON.parse(data!).calls).toBe(50);
  await expect(reserve("192.0.2.63")).rejects.toMatchObject({ reason: "site" });
});
it("stops long requests and budget exhaustion even with new IPs", async () => {
  await expect(reserve(undefined, "", 33000)).rejects.toMatchObject({ reason: "length" });
  for (let i = 1; i <= 14; i++) await reserve("192.0.2." + i, "", 32 * 1024);
  await expect(reserve("192.0.2.20", "", 32 * 1024)).rejects.toMatchObject({ reason: "site" });
});
it("fails closed before contacting the paid model if shared storage is offline", async () => {
  vi.mocked(get).mockRejectedValueOnce(new Error("offline"));
  expect((await POST(req())).status).toBe(503);
  data = "{}";
  expect((await POST(req())).status).toBe(503);
  expect(fetch).not.toHaveBeenCalled();
});
it("gives each seat its own response to a correction without a universal motive prompt", () => {
  for (const language of ["en", "zh"]) {
    const frames = PERSONAS.map(p => dialogueFrame(p, requestSchema.parse({
      language, personaId: p.id, messages: [{role:"user",content:question},{role:"user",content:language === "zh" ? "更正，是我借的伞。" : "Actually I borrowed it."}],
    }), [], false));
    expect(new Set(frames).size).toBe(5);
    expect(frames.join(" ")).not.toMatch(/动机|站得住|opposite motives|conjecture:/i);
  }
});
