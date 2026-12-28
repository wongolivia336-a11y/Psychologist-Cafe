import { publicFlash } from "./provider";
import { z } from "zod";

export const flash = "deepseek-flash";
export const pro = "deepseek-v4-pro";
export type DeepSeekModel = typeof flash | typeof pro;

// Only a server setting can select the more expensive model.
export function deepSeekModel(): DeepSeekModel {
  return !publicFlash() && process.env.CAFE_DEEPSEEK_MODEL === pro ? pro : flash;
}

export const deepSeekUsage = z.object({
  prompt_tokens: z.number().int().nonnegative(),
  prompt_cache_hit_tokens: z.number().int().nonnegative(),
  prompt_cache_miss_tokens: z.number().int().nonnegative(),
  completion_tokens: z.number().int().nonnegative(),
}).refine(u => u.prompt_tokens === u.prompt_cache_hit_tokens + u.prompt_cache_miss_tokens);
export type DeepSeekUsage = z.infer<typeof deepSeekUsage>;

// CNY per million tokens, https://api-docs.deepseek.com/zh-cn/quick_start/pricing/
// Prices checked 2026-12-28. Public holidays are billed at off-peak rates.
// Treat unrecognised weekday holidays as peak for conservative estimates.
export function peakTime(at: Date) {
  const day = at.getUTCDay(), h = at.getUTCHours();
  return day > 0 && day < 6 && ((h >= 1 && h < 4) || (h >= 6 && h < 10));
}
export function costCny(model: DeepSeekModel, usage: DeepSeekUsage, peak: boolean) {
  const [hit, miss, output] = model === pro ? [0.15, 4.5, 13.5] : [0.02, 1, 4];
  return (usage.prompt_cache_hit_tokens * hit + usage.prompt_cache_miss_tokens * miss
    + usage.completion_tokens * output) * (peak ? 2 : 1) / 1e6;
}

export const maxOutput = 384;

// Optional, server-side accounting. Do not include user text or credentials in this interface.
export type DeepSeekMeter = {
  reserve(model: DeepSeekModel, inputBytes: number, outputTokens: number): void | Promise<void>;
  settle?(model: DeepSeekModel, usage: DeepSeekUsage, name: string): void;
};
