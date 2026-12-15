import { useEffect, useRef, useState } from "react";
import type { Guest } from "@/lib/guests";
import type { ChatMessage, Source, StreamEvent, TurnInput } from "@/lib/ai/contract";
import { ask } from "@/lib/ai/client";
import { loadNotebook, recallNotes } from "@/lib/notes";

type Mode = Extract<StreamEvent, { event: "done" }>["data"]["mode"];
export type Line = ChatMessage & { sources?: Source[]; mode?: Mode; recalled?: number };

export function useConversation(guest: Guest, topic: number) {
  const [lines, setLines] = useState<Line[]>([]);
  const [draft, write] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const controller = useRef<AbortController | null>(null);

  useEffect(() => () => controller.current?.abort(), []);

  async function send(text: string, context: Pick<TurnInput, "memory" | "dish">) {
    if (!text.trim() || controller.current) return;
    const request = new AbortController();
    controller.current = request;
    const user: Line = { role: "user", content: text.trim() };
    const notebook = loadNotebook();
    const notes = notebook.recall ? recallNotes(notebook.notes, guest.id, user.content).map(note => note.text) : [];
    const prior = lines.map(({ role, content, receipt }) => ({ role, content, receipt }));
    let answer: Line = { role: "assistant", content: "" };
    setBusy(true);
    setError("");
    write("");
    setLines([...lines, user, answer]);
    try {
      await ask({
        personaId: guest.id, topic, notes, ...context,
        messages: [...prior.slice(-30), user],
      }, request.signal, frame => {
        if (request.signal.aborted) return;
        switch (frame.event) {
          case "text":
            answer = { ...answer, content: answer.content + frame.data.text };
            break;
          case "sources":
            answer = { ...answer, sources: frame.data };
            break;
          case "done": {
            const { mode, receipt } = frame.data;
            answer = { ...answer, mode, receipt, recalled: mode === "live" || mode === "local" ? notes.length : 0 };
            break;
          }
        }
        setLines([...lines, user, answer]);
      });
    } catch (cause) {
      setLines(lines);
      write(text);
      if (!request.signal.aborted) {
        setError(cause instanceof Error && !(cause instanceof TypeError) ? cause.message : "网络中断，内容已放回输入框。");
      }
    } finally {
      controller.current = null;
      setBusy(false);
    }
  }

  return { lines, busy, send, stop: () => controller.current?.abort(), draft, write, error };
}
