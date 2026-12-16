import { mkdir, writeFile, readFile } from "node:fs/promises";
import path from "node:path";
import { files, directory, revision, verified, type Asset } from "../src/lib/rag/encoder";

async function ensure(name: Asset) {
  const destination = path.join(directory, name);
  const cached = await readFile(destination).catch(() => null);
  if (cached && verified(cached, name)) return;
  const file = name.endsWith(".onnx") ? "onnx/" + name : name;
  const url = `https://huggingface.co/Xenova/bge-small-zh-v1.5/resolve/${revision}/${file}`;
  const response = await fetch(url, { signal: AbortSignal.timeout(90_000) });
  if (!response.ok) throw new Error("BGE HTTP " + response.status);
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (!verified(bytes, name)) throw new Error("BGE checksum mismatch");
  await writeFile(destination, bytes);
}

if (process.env.CAFE_ENCODER !== "off") {
  try {
    await mkdir(directory, { recursive: true });
    for (const file of Object.keys(files)) await ensure(file as Asset);
    console.log("BGE 中文编码器已校验。");
  } catch (error) {
    if (process.argv.includes("--required")) throw error;
    console.warn("无法准备中文编码器，将使用词项和主题检索。", (error as Error).name);
  }
}
