import { useLanguage } from "./Language";
import { useEffect, useRef, useState } from "react";
import type { GuestId } from "@/lib/guests";
import { createReceiver } from "@/lib/voice/receiver";
import { createReader } from "@/lib/voice/reader";
import { createSpeaker } from "@/lib/voice/speaker";
import { greetingFor, preferredVoice, rememberVoice, type Voice } from "@/lib/voice/voices";
import { collectTurn } from "@/lib/voice/turn";
import { isInterruption, monitorSpeech } from "@/lib/voice/interruption";

type Phase = "connecting" | "loading" | "listening" | "thinking" | "speaking" | "error";
type View = {
  phase: Phase;
  from: number;
  meter?: AnalyserNode;
  playback?: AnalyserNode;
  voice: Voice;
  muted: boolean;
  pending: boolean;
  heard: string;
  reply: string;
  phrase: string;
  error: string;
  noAudio: boolean;
  device?: boolean;
  since?: number;
};
type Ask = (words: string, spoken: boolean, delta: (chunk: string) => void) => Promise<boolean | undefined>;

export function conversation(en: boolean, seat: GuestId, from: number, render: (view: View) => void, ask: Ask, stop: () => void) {
  let view: View = {
    phase: "connecting", from, voice: preferredVoice(seat, en), muted: false,
    pending: false, heard: "", reply: "", phrase: "", error: "", noAudio: false,
  };
  let ended = false;
  let serial = 0;
  let echoUntil = 0, recent = "";
  let stopMonitor: (() => void) | undefined;
  let reader: ReturnType<typeof createReader> | undefined;
  let generating = false;
  const sound = createSpeaker();
  function update(patch: Partial<View>) {
    if (ended) return;
    view = { ...view, ...patch };
    render(view);
  }
  const turn = collectTurn(heard => update({ heard, pending: true, reply: "", phrase: "", noAudio: false }), text => void send(text, true), 220);
  const mic = createReceiver({
    ready(meter) {
      sound.prime(view.voice);
      const first = !view.since;
      update({ meter, since: view.since ?? Date.now() });
      if (first) replay();
      else listen();
    },
    loading() {
      sound.prime(view.voice);
      turn.clear();
      update({ phase: "loading", heard: "", pending: false });
    },
    words(words, final) {
      if (ended || view.muted || view.phase === "error" || !words.trim()) return;
      const talking = view.phase === "speaking" || view.phase === "thinking";
      if (talking || (!view.pending && performance.now() < echoUntil)) {
        if (!isInterruption(words, final, recent)) return;
        if (talking) interrupt();
      }
      turn.update(words, final);
    },
    error(error) {
      turn.clear();
      cancelReply();
      mic.close();
      update({ phase: "error", pending: false, error, meter: undefined, playback: undefined });
    },
  }, en);
  function listen() {
    if (ended || view.phase === "error") return;
    stopMonitor?.();
    stopMonitor = undefined;
    if (view.phase === "speaking") echoUntil = performance.now() + 650;
    update({ phase: "listening", phrase: "", playback: undefined });
    if (!view.muted) mic.listen();
  }
  function cancelReply() {
    serial++;
    reader?.stop();
    stopMonitor?.();
    stopMonitor = undefined;
    if (generating) stop();
    generating = false;
  }
  function interrupt() {
    if (view.phase !== "speaking" && view.phase !== "thinking") return;
    cancelReply();
    listen();
  }
  function newReader() {
    reader?.stop();
    stopMonitor?.();
    stopMonitor = undefined;
    recent = "";
    if (!view.muted) mic.listen();
    turn.clear();
    update({ phase: "thinking", pending: false, phrase: "", noAudio: false, playback: undefined });
    return reader = createReader(sound, view.voice,
      (phrase, playback) => {
        recent = (view.phrase + phrase).slice(-220);
        if (!stopMonitor && playback && view.meter && !view.muted) stopMonitor = monitorSpeech(view.meter, sound.duck);
        update({ phase: "speaking", phrase, playback, device: !playback });
      },
      () => update({ noAudio: true, phrase: "", playback: undefined, phase: "thinking" }),
      listen,
    );
  }
  function replay(voice = view.voice) {
    if (ended || !view.meter || generating || view.pending) return;
    sound.wake();
    if (voice !== view.voice) {
      rememberVoice(seat, voice);
      update({ voice });
    }
    newReader().append(view.reply || greetingFor(voice), true);
  }
  async function send(words: string, spoken: boolean) {
    if (ended || !view.meter || generating || !words.trim()) return false;
    const id = ++serial;
    generating = true;
    update({ heard: words, reply: "" });
    const output = newReader();
    const complete = await ask(words, spoken, delta => {
      if (id !== serial) return;
      update({ reply: view.reply + delta });
      output.append(delta);
    });
    if (id !== serial || ended) return false;
    generating = false;
    if (complete) output.append("", true);
    else {
      output.stop();
      listen();
    }
    return complete;
  }
  return {
    connect() {
      render(view);
      return mic.connect();
    },
    interrupt, replay,
    submit: () => turn.flush(),
    type: (text: string) => send(text, false),
    mute() {
      update({ muted: !view.muted });
      if (view.muted) {
        stopMonitor?.();
        stopMonitor = undefined;
        turn.clear();
        mic.pause();
        if (view.pending) update({ heard: "", pending: false });
      } else {
        mic.listen();
        if (view.meter && view.playback) stopMonitor = monitorSpeech(view.meter, sound.duck);
      }
    },
    close() {
      ended = true;
      cancelReply();
      turn.clear();
      mic.close();
      sound.close();
    },
  };
}

export function useVoiceCall(seat: GuestId, lineCount: number, ask: Ask, stop: () => void) {
  const { en } = useLanguage();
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
    const call = session.current = conversation(en, seat, lineCount, display, (...args) => callbacks.current.ask(...args), () => callbacks.current.stop());
    void call.connect();
  }
  if (!view) return { start, phase: undefined, hangup } as const;
  return {
    ...view, mini, minimize, start, hangup,
    mute: () => session.current?.mute(),
    interrupt: () => session.current?.interrupt(),
    replay: (voice?: Voice) => session.current?.replay(voice),
    submit: () => session.current?.submit(),
    type: (words: string) => session.current?.type(words),
  };
}

export type Call = Extract<ReturnType<typeof useVoiceCall>, View>;
