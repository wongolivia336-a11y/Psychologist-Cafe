import { randomBytes } from "node:crypto";

// An explicit port selects a local llama.cpp server. Clients cannot choose an endpoint.
export function llamaPort() {
  const port = Number(process.env.CAFE_LLAMA_PORT);
  return Number.isInteger(port) && port > 0 && port <= 65535 ? port : undefined;
}

const localSecret = randomBytes(32).toString("hex");
export function receiptKey() {
  if (llamaPort()) return localSecret;
  return process.env.CAFE_RECEIPT_SECRET?.trim() ||
    (provider() === "anthropic" && process.env.ANTHROPIC_API_KEY?.trim()) || localSecret;
}

export function provider() {
  // A hosted deployment must explicitly opt into a remote provider. A stale
  // provider key must never act as a paid fallback when the budget runs out.
  const backend = process.env.CAFE_BACKEND;
  if (backend === "embedded") return "embedded";
  if (backend === "deepseek") return process.env.DEEPSEEK_API_KEY?.trim() ? "deepseek" : undefined;
  if (backend === "gateway") return "gateway";
  if (backend && backend !== "anthropic") return;
  if (process.env.VERCEL && backend !== "anthropic") return;
  if (llamaPort()) return "llama.cpp";
  if (process.env.ANTHROPIC_API_KEY?.trim()) return "anthropic";
}
