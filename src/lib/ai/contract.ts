import { z } from "zod";
import { NOTE_LENGTH } from "../notes";
import type { Ranking } from "./reading";

export const requestSchema = z.object({
  language: z.enum(["zh", "en"]).optional(),
  voice: z.boolean().optional(),
  showOpening: z.boolean().optional(),
  personaId: z.string().min(1).max(40).default("all"),
  messages: z.array(z.object({
    role: z.enum(["user", "assistant"]),
    content: z.string().trim().min(1).max(3000),
    receipt: z.string().max(2048).optional(),
  })).min(1).max(32),
  dish: z.object({
    items: z.array(z.string().max(120)).max(12),
    colors: z.array(z.string().max(40)).max(12),
    temperature: z.string().max(20).optional(),
    note: z.string().max(500).optional(),
  }).nullish(),
  memory: z.object({
    object: z.string().max(120),
    label: z.string().max(500),
  }).nullish(),
  notes: z.array(z.string().trim().min(1).max(NOTE_LENGTH)).max(2).default([]),
}).refine(body => body.messages.at(-1)?.role === "user");

export type TurnInput = z.infer<typeof requestSchema>;
export type ChatMessage = TurnInput["messages"][number];
export type Source = {
  id: string;
  title: string;
  section: string;
  author: string;
  license: string;
  excerpt: string;
  sourcePage?: string;
  used: boolean;
  quote?: string;
  translator?: string;
  year?: number;
  lang?: string;
};

export type StreamEvent =
  | { event: "text"; data: { text: string; silent?: boolean } }
  | { event: "sources"; data: Source[] }
  | { event: "error"; data: { message: string; partial?: boolean } }
  | { event: "done"; data: { mode: "live" | "local" | "fallback" | "memory" | "quiet" | "crisis";
      provider?: "anthropic" | "llama.cpp" | "gateway" | "embedded" | "deepseek"; ranking?: Ranking; encoded?: boolean; receipt?: string } };
