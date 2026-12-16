import path from "node:path";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import type { Chunk } from "./types";
import { cosine } from "./embeddings";

export const revision = "75c43b069aac4d136ba6bc1122f995fedcfd2781";
export const files = {
  "tokenizer.json": "48cea5d44424912a6fd1ea647bf4fe50b55ab8b1e5879c3275f80e339e8fae26",
  "model_quantized.onnx": "15b717c382bcb518ba457b93ea6850ede7f4f1cd8937454aa06972366cd19bcc",
};
export type Asset = keyof typeof files;
export const directory = path.join(process.cwd(), "data", "encoder");
export const verified = (bytes: Uint8Array, name: Asset) =>
  createHash("sha256").update(bytes).digest("hex") === files[name];

async function readAsset(name: Asset) {
  const bytes = await readFile(path.join(directory, name));
  if (!verified(bytes, name)) throw new Error("Encoder checksum mismatch");
  return bytes;
}

async function loadEncoder() {
  const [model, vocabulary] = await Promise.all([readAsset("model_quantized.onnx"), readAsset("tokenizer.json")]);
  const [ort, { Tokenizer }] = await Promise.all([import("onnxruntime-web"), import("@huggingface/tokenizers")]);
  ort.env.wasm.numThreads = 1;
  const session = await ort.InferenceSession.create(model, { executionProviders: ["wasm"] });
  const tokenizer = new Tokenizer(JSON.parse(vocabulary.toString("utf8")), {});

  return async (text: string) => {
    const { ids } = tokenizer.encode(text);
    const tokens = ids.length > 256 ? [...ids.slice(0, 255), ids.at(-1)!] : ids;
    const tensor = (data: number[]) => new ort.Tensor("int64", BigInt64Array.from(data, BigInt), [1, data.length]);
    const feeds = {
      input_ids: tensor(tokens),
      attention_mask: tensor(tokens.map(() => 1)),
      token_type_ids: tensor(tokens.map(() => 0)),
    };
    const result = await session.run(feeds);
    const hidden = result.last_hidden_state;
    if (!hidden || hidden.dims.length !== 3) throw new Error("Unexpected BGE output");
    // BGE uses the first token, not a mean over the padded sequence.
    const embedding = Array.from(hidden.data.slice(0, hidden.dims[2]), Number);
    for (const output of Object.values(result)) output.dispose();
    return embedding;
  };
}

let encoder: ReturnType<typeof loadEncoder> | undefined;
export async function encode(text: string) {
  encoder ??= loadEncoder();
  return (await encoder)(text);
}

export type ConceptVectors = { revision: string; vectors: Record<string, number[][]> };
export async function buildConceptVectors(cards: Chunk[]): Promise<ConceptVectors> {
  const vectors: ConceptVectors["vectors"] = {};
  for (const card of cards) {
    const [lead, ...examples] = card.text.split(/\n\s*\n/);
    // Keep the everyday scene separate so that specialist terminology doesn't drown it out.
    const passages = [card.question || card.section, card.section + " " + lead, ...examples];
    vectors[card.id] = [];
    for (const passage of passages) vectors[card.id].push(await encode(passage));
  }
  return { revision, vectors };
}

export async function semanticScores(query: string, pool: ConceptVectors, signal: AbortSignal) {
  if (pool.revision !== revision) throw new Error("Stale concept index");
  signal.throwIfAborted();
  const needle = await encode(query);
  signal.throwIfAborted();
  const scores = Object.entries(pool.vectors).map(([id, passages]) =>
    [id, Math.max(...passages.map(v => cosine(needle, v)))] as const);
  return new Map(scores);
}
