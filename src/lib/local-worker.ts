import { setTimeout as delay } from "node:timers/promises";

// A supervised worker may be between processes. Retry only until the response
// headers arrive. Never replay a partially delivered answer or a remote request.
export async function localRequest(url: string, init: RequestInit & { signal: AbortSignal }, restartMs = 24000) {
  const deadline = Date.now() + (process.env.CAFE_SUPERVISED === "1" ? restartMs : 0);
  for (let pause = 200; ; pause = Math.min(800, pause * 2)) {
    init.signal.throwIfAborted();
    try {
      const response = await fetch(url, init);
      if (response.status !== 503 || Date.now() >= deadline) return response;
      await response.body?.cancel();
    } catch (error) {
      init.signal.throwIfAborted();
      // A pooled connection can fail with ECONNRESET or UND_ERR_SOCKET
      // before the old process has released its loopback port.
      if (!(error instanceof TypeError) || Date.now() >= deadline) throw error;
    }
    await delay(pause, undefined, { signal: init.signal });
  }
}
