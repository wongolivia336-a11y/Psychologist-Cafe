import type { TurnInput } from "./ai/contract";
export type Photo = { preview: string; dish: NonNullable<TurnInput["dish"]> };

export const canDescribePhoto = process.env.NEXT_PUBLIC_CAFE_VISION === "1";

function sample(ctx: CanvasRenderingContext2D, en: boolean) {
  const { width, height } = ctx.canvas;
  const counts = new Map<string, number>();
  const data = ctx.getImageData(0, 0, width, height).data;
  function record(color: string) { counts.set(color, (counts.get(color) ?? 0) + 1); }
  const step = Math.max(1, Math.floor(Math.max(width, height) / 64));
  for (let y = 0; y < height; y += step) for (let x = 0; x < width; x += step) {
    const i = (y * width + x) * 4;
    if (data[i + 3] < 128) continue;
    const r = data[i], g = data[i + 1], b = data[i + 2];
    const high = Math.max(r,g,b);
    if (high < 60) record("墨黑");
    else if (high - Math.min(r,g,b) < 30) record(high > 210 ? "米白" : "灰色");
    else if (b === high) record("蓝色");
    else if (g === high) record("绿色");
    else record(g < r * .6 ? "暗红" : "赭黄");
  }
  const palette: Record<string, string> = { 墨黑: "Ink", 米白: "Cream", 灰色: "Grey", 蓝色: "Blue", 绿色: "Green", 暗红: "Burgundy", 赭黄: "Ochre" };
  const names = [...counts].sort((a,b) => b[1] - a[1]).slice(0, 3).map(([name]) => name);
  return { items: [], colors: en ? names.map(n => palette[n]) : names };
}

export async function developPhoto(file: File, signal: AbortSignal, en = false): Promise<Photo> {
  if (!/^image\/(jpeg|png|webp|gif)$/.test(file.type) || file.size > 15_000_000) {
    throw new Error("请选择 15 MB 以内的 JPG、PNG、WebP 或 GIF。");
  }
  const image = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  const scale = Math.min(1, 1080 / Math.max(image.width, image.height));
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  const preview = canvas.toDataURL("image/jpeg", .8);
  signal.throwIfAborted();
  if (!canDescribePhoto) return { preview, dish: sample(ctx, en) };
  const response = await fetch("/api/dish", {
    method: "POST", signal, headers: { "content-type": "application/json" },
    body: JSON.stringify({ language: en ? "en" : "zh", mediaType: "image/jpeg", imageBase64: preview.split(",")[1] }),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "照片没能放上桌，请稍后再试。");
  const { items = [], colors = [], temperature, note } = result;
  return { preview, dish: result.local ? sample(ctx, en) : { items, colors, temperature, note } };
}
