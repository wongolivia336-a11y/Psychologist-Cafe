import { useEffect, useRef, useState } from "react";
import { createReceiver } from "@/lib/voice/receiver";
import { createReader } from "@/lib/voice/reader";
import { collectTurn } from "@/lib/voice/turn";

type Phase = "connecting" | "loading" | "listening" | "thinking" | "speaking" | "error";
type View = {
  phase: Phase;
  meter?: AnalyserNode;
  muted: boolean;
  heard: string;
  reply: string;
  phrase: string;
  error: string;
  noAudio: boolean;
  since?: number;
};
const initial: View = { phase: "connecting", muted: false, heard: "", reply: "", phrase: "", error: "", noAudio: false };
type Ask = (words: string, spoken: boolean, delta: (chunk: string) => void) => Promise<boolean | undefined>;

function conversation(render: (view: View) => void, ask: Ask, stop: () => void) {
  let view = initial;
  let ended = false;
  let serial = 0;
  let echo = 0;
  let reader: ReturnType<typeof createReader> | undefined;
  function update(patch: Partial<View>) {
    if (ended) return;
    view = { ...view, ...patch };
    render(view);
  }
  const turn = collectTurn(heard => update({ heard, reply: "", phrase: "" }), text => void send(text, true));
  const mic = createReceiver({
    ready(meter) {
      update({ meter, since: view.since ?? Date.now() });
      listen();
    },
    loading() {
      turn.clear();
      update({ phase: "loading", heard: "" });
    },
    words: turn.update,
    error(error) {
      turn.clear();
      mic.close();
      update({ phase: "error", error, meter: undefined });
    },
  });
  function listen() {
    if (ended || view.phase === "error") return;
    update({ phase: "listening", phrase: "" });
    if (!view.muted) mic.listen();
  }
  function resume() {
    // Let the last audio from the loudspeaker leave the room before reopening.
    window.clearTimeout(echo);
    echo = window.setTimeout(listen, 280);
  }
  function interrupt() {
    if (view.phase !== "speaking" && view.phase !== "thinking") return;
    serial++;
    reader?.stop();
    stop();
    resume();
  }
  async function send(words: string, spoken: boolean) {
    if (ended || !view.meter || !words.trim()) return false;
    const id = ++serial;
    window.clearTimeout(echo);
    mic.pause();
    reader?.stop();
    turn.clear();
    update({ phase: "thinking", heard: words, reply: "", phrase: "" });
    const output = reader = createReader(
      phrase => update({ phase: "speaking", phrase }),
      () => update({ noAudio: true, phrase: "" }),
      resume,
    );
    const complete = await ask(words, spoken, delta => {
      if (id !== serial) return;
      update({ reply: view.reply + delta });
      output.append(delta);
    });
    if (id !== serial || ended) return false;
    if (complete) output.append("", true);
    else {
      output.stop();
      resume();
    }
    return complete;
  }
  return {
    connect: mic.connect, interrupt,
    type: (text: string) => send(text, false),
    mute() {
      update({ muted: !view.muted });
      if (view.phase !== "listening") return;
      if (view.muted) {
        turn.clear();
        mic.pause();
        if (!view.reply) update({ heard: "" });
      } else mic.listen();
    },
    close() {
      ended = true;
      serial++;
      window.clearTimeout(echo);
      turn.clear();
      mic.close();
      reader?.stop();
    },
  };
}

export function useVoiceCall(ask: Ask, stop: () => void) {
  const [view, display] = useState<View>();
  const [mini, minimize] = useState(false);
  const session = useRef<ReturnType<typeof conversation> | null>(null);
  const callbacks = useRef({ ask, stop });
  useEffect(() => { callbacks.current = { ask, stop }; });

  function hangup() {
    session.current?.close();
    session.current = null;
    display(undefined);
    minimize(false);
  }
  useEffect(() => {
    window.addEventListener("pagehide", hangup);
    return () => {
      window.removeEventListener("pagehide", hangup);
      session.current?.close();
    };
  }, []);
  function start() {
    hangup();
    display(initial);
    const call = session.current = conversation(display, (...args) => callbacks.current.ask(...args), () => callbacks.current.stop());
    void call.connect();
  }
  if (!view) return { start, phase: undefined, hangup } as const;
  return {
    ...view, mini, minimize, start, hangup,
    mute: () => session.current?.mute(),
    interrupt: () => session.current?.interrupt(),
    type: (words: string) => session.current?.type(words),
  };
}

export type Call = Extract<ReturnType<typeof useVoiceCall>, View>;
