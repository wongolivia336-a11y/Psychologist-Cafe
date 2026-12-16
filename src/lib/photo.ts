import type { TurnInput } from "./ai/contract";
export type Photo = { preview: string; dish: NonNullable<TurnInput["dish"]> };

function sample(ctx: CanvasRenderingContext2D, en: boolean) {
  const { width, height } = ctx.canvas;
  const names = new Set<string>();
  for (const x of [0.25, 0.5, 0.75]) {
    const [r, g, b] = ctx.getImageData(width*x, height/2, 1, 1).data;
    const high = Math.max(r,g,b);
    if (high < 60) names.add("墨黑");
    else if (high - Math.min(r,g,b) < 30) names.add(high > 210 ? "米白" : "灰色");
    else if (b === high) names.add("蓝色");
    else if (g === high) names.add("绿色");
    else names.add(g < r * .6 ? "暗红" : "赭黄");
  }
  const palette: Record<string, string> = { 墨黑: "Ink", 米白: "Cream", 灰色: "Grey", 蓝色: "Blue", 绿色: "Green", 暗红: "Burgundy", 赭黄: "Ochre" };
  return { items: [], colors: en ? [...names].map(n => palette[n]) : [...names] };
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
  const response = await fetch("/api/dish", {
    method: "POST", signal, headers: { "content-type": "application/json" },
    body: JSON.stringify({ language: en ? "en" : "zh", mediaType: "image/jpeg", imageBase64: preview.split(",")[1] }),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "照片没能放上桌，请稍后再试。");
  const { items = [], colors = [], temperature, note } = result;
  return { preview, dish: result.local ? sample(ctx, en) : { items, colors, temperature, note } };
}
