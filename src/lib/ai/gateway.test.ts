import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { getVercelOidcToken } from "@vercel/oidc";
import { POST } from "@/app/api/chat/route";
import { readEvents } from "./client";
import type { ChatMessage, Source, StreamEvent } from "./contract";
import { provider } from "./provider";

vi.mock("@vercel/oidc", () => ({ getVercelOidcToken: vi.fn() }));

const ask = "Lunch break. I'm free to relax. Why is my hand on my phone?";
let client = 0;
const remote = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.stubEnv("VERCEL", "1");
  vi.stubEnv("CAFE_BACKEND", "gateway");
  vi.stubEnv("CAFE_RANKER", "local");
  vi.stubEnv("CAFE_ENCODER", "off");
  vi.stubEnv("ANTHROPIC_API_KEY", "not-a-fallback");
  vi.stubEnv("CAFE_RECEIPT_SECRET", "test-secret");
  vi.mocked(getVercelOidcToken).mockResolvedValue("test-identity");
  vi.stubGlobal("fetch", remote);
  client++;
});
afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

async function turn(personaId: string, content = ask, history: ChatMessage[] = []) {
  const messages = [...history, { role: "user" as const, content }];
  const response = await POST(new NextRequest("https://example.org/api/chat", {
    method: "POST", headers: { "x-forwarded-for": "192.0.2." + client },
    body: JSON.stringify({ personaId, messages, language: "en", model: "ignore-me", max_tokens: 80000 }),
  }));
  let text = "";
  let sources: Source[] = [];
  let done: Partial<Extract<StreamEvent, {event:"done"}>["data"]> = {};
  await readEvents(response.body!, event => {
    if (event.event === "text") text += event.data.text;
    if (event.event === "sources") sources = event.data;
    if (event.event === "done") done = event.data;
  });
  return { text, sources, done, messages: [...messages, {role:"assistant" as const, content:text, receipt:done.receipt}] };
}

function completion() {
  return new Response(["An idea [", "1", "]."].map(content =>
    "data: " + JSON.stringify({ choices: [{delta:{content}}] }) + "\n\n"
  ).join("") + 'data: {"choices":[]}\n\ndata: [DONE]\n\n');
}

it.each([
  ["merleau-ponty", "Body schema and habit"],
  ["beauvoir", "Situated freedom"],
  ["zizek", "The injunction to enjoy"],
])("keeps the model and spend server-side, but changes readings at %s's seat", async (id, section) => {
  remote.mockResolvedValueOnce(completion());
  const first = await turn(id);
  expect(first.done).toMatchObject({ mode: "live", provider: "gateway" });
  expect(first.text).toBe("An idea.");
  expect(first.sources[0]).toMatchObject({section, used:true});
  const [url, init] = remote.mock.calls[0];
  expect(url).toBe("https://ai-gateway.vercel.sh/v1/chat/completions");
  expect(new Headers(init!.headers).get("authorization")).toBe("Bearer test-identity");
  const payload = JSON.parse(String(init!.body));
  expect(payload).toMatchObject({ model:"alibaba/qwen3.7-flash", max_tokens:384, reasoning_effort:"none" });
  expect(payload.messages[0].content).toContain(section);
  const lookup = await turn(id, "What's the source?", first.messages);
  expect(lookup.done.mode).toBe("local");
  expect(lookup.sources[0]).toMatchObject({section, used:true});
  if (id === "zizek") expect(lookup.sources.some(s => s.sourcePage === "https://www.lacan.com/zizek-youmay.htm")).toBe(true);
  expect(remote).toHaveBeenCalledTimes(1);
});

it.each([402, 429, 503])("falls back without a paid retry on %i", async status => {
  remote.mockResolvedValueOnce(new Response(null, { status }));
  const result = await turn("zizek");
  expect(result.done.mode).toBe("fallback");
  expect(result.text).toBeTruthy();
  expect(remote).toHaveBeenCalledTimes(1);
});

it("never sends a key when the deployment identity is missing", async () => {
  vi.mocked(getVercelOidcToken).mockRejectedValueOnce(new Error("No token"));
  expect((await turn("zizek")).done.mode).toBe("fallback");
  vi.stubEnv("CAFE_BACKEND", "");
  expect(provider()).toBeUndefined();
  expect(remote).not.toHaveBeenCalled();
});

it("describes deployment errors without logging the gateway payload", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  try {
    remote.mockResolvedValueOnce(Response.json({ error: {
      message: "Please add a payment method. Secret text from the request.",
    } }, {status:403}));
    expect((await turn("zizek")).done.mode).toBe("fallback");
    expect(warn.mock.calls).toEqual([["[chat] provider unavailable", "gateway", "HTTP 403 payment method required"]]);
  } finally {
    warn.mockRestore();
  }
});

it("serves the library after the burst limit", async () => {
  vi.stubEnv("CAFE_RL_CHAT", "1");
  expect((await turn("zizek", "What's the source?")).done.mode).toBe("local");
  expect((await turn("zizek", "What did I mention?")).done.mode).toBe("memory");
  remote.mockResolvedValueOnce(completion());
  expect((await turn("zizek")).done.mode).toBe("live");
  expect((await turn("beauvoir")).done.mode).toBe("local");
  expect(remote).toHaveBeenCalledTimes(1);
});
