import { createHash } from "node:crypto";
import { createWriteStream } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";

// Only the pinned CPU binding ships in the function. Never accept a model,
// path, executable or download location from a request.
const weights = "https://huggingface.co/unsloth/Qwen3-0.6B-GGUF/resolve/50968a4468ef4233ed78cd7c3de230dd1d61a56b/Qwen3-0.6B-Q4_K_M.gguf";
const digest = "ac2d97712095a558e31573f62f466a3f9d93990898b0ec79d7c974c1780d524a";
const bytes = 396705472;
const batch = 128;
const maxNew = 136;

// Narrow interface to the CPU addon, pinned in package.json. This avoids
// loading the CLI, build tools, GPU variants and their optional dependencies.
interface Model {
  init(): Promise<boolean>;
  tokenize(value: string, special: boolean): Uint32Array;
  detokenize(tokens: Uint32Array): string;
  isEogToken(id: number): boolean;
}
interface Sampler {
  applyConfig(config: { temperature: number; topK: number; topP: number; seed: number }): void;
  dispose(): void;
}
interface Context {
  init(): Promise<boolean>;
  initBatch(size: number): void;
  addToBatch(seq: number, pos: number, tokens: Uint32Array, logits: Uint32Array): Uint32Array;
  decodeBatch(): Promise<void>;
  sampleToken(index: number, sampler: Sampler): Promise<number>;
  dispose(): Promise<void>;
}
interface Native {
  setLogger(logger: () => void): void;
  loadBackends(directory: string): void;
  init(): Promise<void>;
  AddonModel: new (file: string, options: { gpuLayers: number; useMmap: boolean; addonExports: Native }) => Model;
  AddonContext: new (model: Model, options: { contextSize: number; batchSize: number; threads: number; sequences: number }) => Context;
  AddonSampler: new (model: Model) => Sampler;
}

async function download() {
  const path = join(tmpdir(), "cafe-qwen3-" + process.pid + ".gguf");
  const hash = createHash("sha256");
  let size = 0;
  const response = await fetch(weights, { cache: "no-store", signal: AbortSignal.timeout(35000) });
  if (!response.ok || !response.body) throw Error("download " + response.status);
  try {
    const reader = response.body.getReader();
    await pipeline(async function* () {
      for (;;) {
        const { done, value: chunk } = await reader.read();
        if (done) break;
        size += chunk.length;
        if (size > bytes) throw Error("size");
        hash.update(chunk);
        yield chunk;
      }
    }, createWriteStream(path, { mode: 0o600 }));
    if (size !== bytes || hash.digest("hex") !== digest) throw Error("checksum");
    return path;
  } catch (error) {
    await rm(path, { force: true }).catch(() => {});
    throw error;
  }
}

async function load() {
  const platform = process.platform === "win32" ? "win-x64" : "linux-x64";
  const dir = join(process.cwd(), "node_modules", "@node-llama-cpp", platform, "bins", platform);
  const localRequire = process.getBuiltinModule("module").createRequire(join(process.cwd(), "package.json"));
  const lib = localRequire(join(dir, "llama-addon.node")) as Native;
  lib.setLogger(() => {});
  lib.loadBackends(dir);
  await lib.init();
  const file = process.env.VERCEL ? await download() : process.env.CAFE_GGUF;
  if (!file) throw Error("weights");
  const model = new lib.AddonModel(file, { gpuLayers: 0, useMmap: true, addonExports: lib });
  if (!await model.init()) throw Error("init");
  return { lib, model };
}

let loading: ReturnType<typeof load> | undefined;
let busy = false;
let retryAt = 0;

// A call and its first question can arrive while the same weights are loading.
// Share only that promise. No turn, context or generation slot is needed to warm up.
export async function prepareEmbedded() {
  if (Date.now() < retryAt) throw Error("busy");
  return loading ??= load().catch(error => {
    loading = undefined;
    retryAt = Date.now() + 60_000;
    throw error;
  });
}

type Message = { role: string; content: string };
export function chatTemplate(messages: Message[]) {
  return messages.map(({role, content}) =>
    "<|im_start|>" + role + "\n" + content.replaceAll("<|", "< |") + "<|im_end|>\n"
  ).join("") + "<|im_start|>assistant\n<think>\n\n</think>\n\n";
}

// Check the actual tokenizer: one character can occupy several tokens.
// Drop generated history first. Shorten long turns from the middle so that
// the opening account and the current question both survive a tight budget.
export function fitPrompt(model: Pick<Model, "tokenize">, messages: Message[], prefix: string) {
  let turns = messages;
  const encode = () => model.tokenize(chatTemplate(turns) + prefix, true);
  const fits = (tokens: Uint32Array) => tokens.length + maxNew <= 1024;
  let tokens = encode();
  if (fits(tokens)) return tokens;
  turns = turns.filter(m => m.role !== "assistant");
  tokens = encode();
  for (let limit = 320; !fits(tokens) && limit >= 40; limit /= 2) {
    turns = turns.map(m => {
      if (m.role === "system") return m;
      const chars = [...m.content];
      if (chars.length <= limit) return m;
      const half = limit / 2;
      return { role: m.role, content: chars.slice(0, half).join("") + "…" + chars.slice(-half).join("") };
    });
    tokens = encode();
  }
  return tokens;
}

// Share immutable weights only. Each conversation has a fresh KV cache.
// On a busy single-core instance, keep serving the library without a queue.
export async function* embedded(messages: Message[], signal: AbortSignal, prefix = "", concise = false) {
  if (busy) throw Error("busy");
  busy = true;
  try {
    const { lib, model } = await prepareEmbedded();
    signal.throwIfAborted();
    const prompt = fitPrompt(model, messages, prefix);
    if (prompt.length + maxNew > 1024) throw Error("context");
    const context = new lib.AddonContext(model, { contextSize: 1024, batchSize: batch, sequences: 1, threads: 1 });
    const sampler = new lib.AddonSampler(model);
    try {
      if (!await context.init()) throw Error("init");
      sampler.applyConfig({ temperature: 0.45, seed: 72, topK: 20, topP: 0.9 });
      const generated: number[] = [];
      let emitted = "";
      let index = 0;
      let pos = 0;
      const decode = async (tokens: Uint32Array, final: boolean) => {
        signal.throwIfAborted();
        context.initBatch(tokens.length);
        const logits = context.addToBatch(0, pos, tokens, final ? Uint32Array.of(tokens.length - 1) : new Uint32Array());
        await context.decodeBatch();
        pos += tokens.length;
        if (final) index = logits[0];
      };
      while (pos < prompt.length) await decode(prompt.subarray(pos, pos + batch), pos + batch >= prompt.length);
      for (let n = 0; n < maxNew; n++) {
        signal.throwIfAborted();
        const token = await context.sampleToken(index, sampler);
        if (token < 0 || model.isEogToken(token)) break;
        generated.push(token);
        const text = model.detokenize(Uint32Array.from(generated));
        // Partial byte tokens can temporarily end in a replacement character.
        if (!text.endsWith("\ufffd") && text.length > emitted.length) {
          yield (emitted ? "" : prefix) + text.slice(emitted.length);
          emitted = text;
          if (concise && (text.match(/[。！？]|[.!?](?=\s|$)/g)?.length ?? 0) >= 2) break;
          if (n > 76 && /[.!?。！？]$/.test(text)) break;
        }
        await decode(Uint32Array.of(token), true);
      }
      if (!emitted.trim()) throw Error("empty");
    } finally {
      sampler.dispose();
      await context.dispose();
    }
  } finally {
    busy = false;
  }
}
