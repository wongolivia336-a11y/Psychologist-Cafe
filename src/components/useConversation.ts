import { useLanguage } from "./Language";
import { useEffect, useRef, useState } from "react";
import { guestById, type Guest, type GuestId } from "@/lib/guests";
import type { ChatMessage, Source, StreamEvent, TurnInput } from "@/lib/ai/contract";
import { boundedHistory, tableHistory } from "@/lib/ai/perspective";
import { ask, PartialReplyError } from "@/lib/ai/client";

type Mode = Extract<StreamEvent, { event: "done" }>["data"]["mode"];
export type Line = ChatMessage & { view: GuestId; language?: "zh" | "en"; sources?: Source[]; mode?: Mode; recalled?: number };

export function useConversation(initialView: Guest) {
  const { t, lang } = useLanguage();
  const key = "cafe:session:" + initialView.id;
  // Keep the existing home storage key so older tabs retain their draft and seat.
  const first = initialView.id === "all" ? guestById("beauvoir")! : initialView;
  const [guest, select] = useState(first);
  const [ready, setReady] = useState(false);
  const [lines, setLines] = useState<Line[]>([]);
  const [draft, write] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const spoken = useRef(false);
  const controller = useRef<AbortController | null>(null);

  useEffect(() => {
    try {
      const data = JSON.parse(sessionStorage.getItem(key) ?? "null");
      if (data) {
        select(guestById(data.view) ?? initialView);
        if (typeof data.draft === "string") write(data.draft);
        if (Array.isArray(data.lines) && data.lines.every((line: Line) =>
          typeof line?.content === "string" && guestById(line.view) &&
          (line.role === "assistant" || line.role === "user") &&
          (!line.sources || Array.isArray(line.sources)))) setLines(data.lines);
      }
    } catch { /* The composer also works with storage disabled. */ }
    setReady(true);
    return () => controller.current?.abort();
  }, [key, initialView]);

  useEffect(() => {
    if (!ready) return;
    try {
      // During a stream restore the pending question, never a partial answer.
      const pending = busy && lines.at(-1)?.role === "assistant" && !lines.at(-1)?.mode;
      const complete = pending ? lines.slice(0, -2) : lines;
      const saved = boundedHistory(complete.filter((line, i, items) =>
        line.mode !== "crisis" && items[i + 1]?.mode !== "crisis"));
      const input = pending && !spoken.current && !draft ? lines.at(-2)?.content : draft;
      if (!saved.length && !input && guest.id === first.id) sessionStorage.removeItem(key);
      else sessionStorage.setItem(key, JSON.stringify({ view: guest.id, lines: saved, draft: input }));
    } catch { /* Storage unavailable or full. */ }
  }, [ready, key, guest, initialView, busy, lines, draft]);

  function reset() {
    if (controller.current) return;
    setLines([]);
    setError("");
    select(first);
    write("");
  }

  async function send(text: string, context: Pick<TurnInput, "memory" | "dish" | "notes">,
    call?: { spoken: boolean; delta: (chunk: string) => void }) {
    if (!text.trim() || controller.current) return;
    const request = new AbortController();
    controller.current = request;
    spoken.current = !!call?.spoken;
    const user: Line = { role: "user", content: text.trim(), view: guest.id, language: lang };
    const prior = tableHistory(lines, guest.id, user.content);
    let answer: Line = { role: "assistant", content: "", view: guest.id, language: lang };
    setBusy(true);
    setError("");
    if (!call?.spoken) write("");
    setLines([...lines, user, answer]);
    try {
      await ask({
        language: lang, personaId: guest.id, voice: !!call, showOpening: lines.length === 0, ...context,
        messages: [...boundedHistory(prior), user],
      }, request.signal, frame => {
        if (request.signal.aborted) return;
        switch (frame.event) {
          case "text":
            if (!frame.data.silent) call?.delta(frame.data.text);
            answer = { ...answer, content: answer.content + frame.data.text };
            break;
          case "sources":
            answer = { ...answer, sources: frame.data };
            break;
          case "done": {
            const { mode, receipt } = frame.data;
            answer = { ...answer, mode, receipt, recalled: mode === "quiet" || mode === "crisis" ? 0 : context.notes.length };
            break;
          }
        }
        setLines([...lines, user, answer]);
      });
    } catch (cause) {
      // Only preserve already filtered complete sentences. A partial answer
      // has no receipt and cannot become evidence or trusted model history.
      if (cause instanceof PartialReplyError && answer.content && !request.signal.aborted) {
        setLines([...lines, user, answer]);
      } else if (call && request.signal.aborted) {
        setLines(answer.content ? [...lines, user, answer] : [...lines, user]);
      } else {
        setLines(lines);
        if (!call?.spoken) write(current => current || text);
      }
      if (!request.signal.aborted) {
        setError(cause instanceof Error && !(cause instanceof TypeError) ? cause.message : call?.spoken ? t("网络中断，请再说一次。", "Connection lost. Please say that again.") : t("网络中断，内容已放回输入框。", "Connection lost. Your draft is back in the box."));
      }
      return false;
    } finally {
      controller.current = null;
      setBusy(false);
    }
    return true;
  }

  return { guest, select, reset, lines, busy, send, stop: () => controller.current?.abort(), draft, write, error };
}
