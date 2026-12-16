import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import { library } from "@/lib/guests";
import { CallTranscript } from "./CallTranscript";
import type { Line } from "./useConversation";

afterEach(() => vi.unstubAllGlobals());

const lines: Line[] = [
  { role: "assistant", view: "all", content: "上次的通话" },
  { role: "user", view: "all", content: "今天又泡了两杯。" },
  { role: "assistant", view: "all", content: "你什么时候发现的？是拿杯子的时候吗？" },
];
type Props = React.ComponentProps<typeof CallTranscript>;
function render(call: Partial<Props["call"]>, error = "") {
  vi.stubGlobal("React", React);
  return renderToStaticMarkup(createElement(CallTranscript, {
    guest: library, lines, error,
    call: { from: 1, voice: "linen", phase: "listening", pending: false, heard: "", reply: "", phrase: "", ...call },
  }));
}

it("shows a partial transcript once alongside the earlier exchange", () => {
  const html = render({ pending: true, heard: "她六月搬走" });
  expect(html).not.toContain("上次的通话");
  expect(html.match(/她六月搬走/g)).toHaveLength(1);
  expect(html).toContain("今天又泡了两杯。");
  expect(html).toContain("bubble mine transcribing");
  expect(html).toContain("bubble theirs");
});

it("keeps both voices visible and highlights the current phrase without repeating the turn", () => {
  const html = render({ phase: "speaking", heard: lines[1].content, reply: lines[2].content, phrase: "是拿杯子的时候吗？" });
  expect(html.match(/今天又泡了两杯。/g)).toHaveLength(1);
  expect(html).toContain("你什么时候发现的？<mark>是拿杯子的时候吗？</mark>");
});

it("retains the uncommitted question on network failure and keeps greetings out of history", () => {
  const html = render({ heard: "它还在吗？" }, "连接断开");
  expect(html).toContain("它还在吗？");
  expect(html).toContain("连接断开");
  expect(html).not.toContain("transcribing");
  expect(html).not.toContain("我在听，慢慢说");
  expect(render({ from: lines.length })).toContain("我在听，慢慢说");
});
