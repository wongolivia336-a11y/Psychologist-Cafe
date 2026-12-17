import { randomBytes } from "node:crypto";

// An explicit port selects a local llama.cpp server. Clients cannot choose an endpoint.
export function llamaPort() {
  const port = Number(process.env.CAFE_LLAMA_PORT);
  return Number.isInteger(port) && port > 0 && port <= 65535 ? port : undefined;
}

const localSecret = randomBytes(32).toString("hex");
export function receiptKey() {
  return llamaPort() ? localSecret : process.env.ANTHROPIC_API_KEY?.trim() || localSecret;
}

export function provider() {
  if (llamaPort()) return "llama.cpp";
  if (process.env.ANTHROPIC_API_KEY?.trim()) return "anthropic";
}
