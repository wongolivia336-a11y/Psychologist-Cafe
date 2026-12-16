import React, { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import Library from "./Library";
import { LanguageProvider } from "./Language";
import { library } from "@/lib/guests";
import { getCatalogue } from "@/lib/rag/catalogue";
import { englishNotes } from "@/lib/english-notes";
import { availableVoices, greetingFor, preferredVoice } from "@/lib/voice/voices";
import { collectTurn, splitSpeech } from "@/lib/voice/turn";

afterEach(() => vi.unstubAllGlobals());

it("renders both landing pages and all thirty English entries before hydration", async () => {
  vi.stubGlobal("React", React);
  const { default: Desk } = await import("./Desk");
  const catalogue = await getCatalogue();
  const desk = h(Desk, { ...catalogue, initialView: library });
  const render = (initial: "zh" | "en", children: React.ReactNode = desk) => renderToStaticMarkup(h(LanguageProvider, { initial, children }));
  const en = render("en");
  expect(en).toContain("If you owed no explanation,");
  expect(en).toContain("Start voice call");
  expect(en).toContain("中文");
  expect(en).not.toContain("语音聊");
  expect(render("zh")).toContain("语音聊");
  const cards = render("en", h(Library, { ...catalogue, onClose() {}, onChoose() {} }));
  for (const entry of Object.values(englishNotes)) expect(cards).toContain(entry.title);
  expect(cards).toContain("The Coming of Age");
  expect(cards).not.toContain("章节导读");
});

it("keeps the welcome clip whole, preserves word boundaries and separates voices", () => {
  expect(preferredVoice("beauvoir", true)).not.toBe(preferredVoice("beauvoir"));
  for (const id of availableVoices(true)) {
    expect(availableVoices(false)).not.toContain(id);
    const welcome = greetingFor(id);
    expect(splitSpeech(welcome, true).phrases).toEqual([welcome]);
  }
  const send = vi.fn();
  const t = collectTurn(vi.fn(), send);
  t.update("I work", true);
  t.update("at the bookstore", true);
  t.flush();
  expect(send).toHaveBeenCalledExactlyOnceWith("I work at the bookstore");
  expect(splitSpeech("It costs 3.50. Next").phrases).toEqual(["It costs 3.50."]);
  const long = "house ".repeat(44).trim();
  expect(splitSpeech(long, true).phrases.join(" ")).toBe(long);
});
