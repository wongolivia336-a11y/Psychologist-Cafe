import { NextRequest } from "next/server";
import { afterEach, expect, it, vi } from "vitest";
import { prepareEmbedded } from "@/lib/ai/embedded";
import { POST } from "./route";

vi.mock("@/lib/ai/embedded", () => ({ prepareEmbedded: vi.fn(), embedded: vi.fn() }));

function prime(site = "same-origin", body: unknown = { warm: true }) {
  return POST(new NextRequest("https://cafe.example/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json", "sec-fetch-site": site },
    body: JSON.stringify(body),
  }));
}

afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("loads weights for a same-origin call without generating or sending a message", async () => {
  vi.stubEnv("CAFE_BACKEND", "embedded");
  expect((await prime("cross-site")).status).toBe(403);
  expect((await prime("same-origin", { warm: true, extra: true })).status).toBe(400);
  expect(prepareEmbedded).not.toHaveBeenCalled();
  const response = await prime();
  expect(response.status).toBe(204);
  expect(response.body).toBeNull();
  expect(prepareEmbedded).toHaveBeenCalledOnce();
  vi.mocked(prepareEmbedded).mockRejectedValueOnce(new Error("offline"));
  expect((await prime()).status).toBe(503);
});

it("never calls a paid provider for warmup", async () => {
  vi.stubEnv("CAFE_BACKEND", "gateway");
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  expect((await prime()).status).toBe(204);
  expect(prepareEmbedded).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
});
