import { useLanguage } from "./Language";
import { displayName } from "@/lib/locale";
import { useEffect, useRef, useState } from "react";
import type { Guest } from "@/lib/guests";
import { createReader } from "@/lib/voice/reader";
import { createSpeaker } from "@/lib/voice/speaker";
import { greetingFor, preferredVoice, rememberVoice, availableVoices, voices, type Voice } from "@/lib/voice/voices";
import Dialog from "./Dialog";
import { Icon } from "./Icon";

// Reading a message and trying a voice work even without microphone permission.
export function usePlayback() {
  const { t } = useLanguage();
  const session = useRef<ReturnType<typeof createReader> | null>(null);
  const output = useRef<ReturnType<typeof createSpeaker> | null>(null);
  const [active, setActive] = useState<string>();
  const [issue, setIssue] = useState("");

  function stop() {
    session.current?.stop();
    session.current = null;
    output.current?.close();
    output.current = null;
    setActive(undefined);
    setIssue("");
  }
  useEffect(() => {
    window.addEventListener("pagehide", stop);
    return () => {
      window.removeEventListener("pagehide", stop);
      session.current?.stop();
      output.current?.close();
    };
  }, []);

  function play(key: string, text: string, voice: Voice) {
    stop();
    if (key === active) return;
    setActive(key);
    const sound = output.current = createSpeaker();
    const reader = session.current = createReader(sound, voice, () => {},
      () => setIssue(t("声音没有播放，点一下再试。", "Audio didn’t play. Tap to try again.")),
      () => {
        sound.close();
        output.current = null;
        session.current = null;
        setActive(undefined);
      });
    reader.append(text, true);
  }
  return { active, issue, play, stop };
}

export function VoiceShelf({ seat, close }: { seat: Guest; close: () => void }) {
  const { t, en } = useLanguage();
  const [choice, choose] = useState(() => preferredVoice(seat.id, en));
  const sample = usePlayback();
  return <Dialog title={en ? "Voice · " + displayName(seat, en) : seat.short + "的声线"} onClose={close}>
    <div className="voice-list">
      {availableVoices(en).map((id, i) => {
        const voice = voices[id];
        const current = id === choice, playing = sample.active === id;
        return <button key={id} aria-pressed={current} onClick={() => {
          choose(id);
          rememberVoice(seat.id, id);
          sample.play(id, greetingFor(id), id);
        }}>
          <i>0{i + 1}</i>
          <b>{voice.name}</b>
          <small>{voice.model === "kokoro" ? t("细腻 · 稍慢", "Soft · Unhurried") : t("轻快", "Bright")}</small>
          {current && <Icon name="check" size={16}/>}
          <span data-playing={playing}><Icon name={playing ? "stop" : "speaker"}/></span>
        </button>;
      })}
    </div>
    <p role="status" className="hint">{sample.issue || t("点一下试听并选用，下次入席还会是这个声音。", "Tap to hear and select a voice for your next visit.")}</p>
  </Dialog>;
}
