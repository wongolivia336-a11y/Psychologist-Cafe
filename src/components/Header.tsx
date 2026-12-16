"use client";

import { useLanguage } from "./Language";
import Link from "next/link";
import type { Note } from "@/lib/notes";
import { useEffect, useRef, useState } from "react";
import { Mark, Icon } from "./Icon";
import ArtDirectionControl from "./ArtDirectionControl";
import { Notebook } from "./Notebook";

function Rain() {
  const { t } = useLanguage();
  const audio = useRef<AudioContext | null>(null);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => () => { void audio.current?.close(); }, []);

  // A stereo bed of filtered noise plus sparse raindrops. Only allocate after a gesture.
  async function toggle() {
    try {
      if (!audio.current) {
        const ctx = new AudioContext();
        audio.current = ctx;
        const buffer = ctx.createBuffer(2, ctx.sampleRate * 12, ctx.sampleRate);
        for (let channel = 0; channel < 2; channel++) {
          const samples = buffer.getChannelData(channel);
          let low = 0;
          for (let i = 0; i < samples.length; i++) {
            low = low * 0.94 + (Math.random() - 0.5) * 0.045;
            samples[i] = low;
          }
          for (let i = 0; i < 620; i++) {
            const offset = Math.floor(Math.random() * (samples.length - 3500));
            const hz = 600 + Math.random() * 2100;
            for (let t = 0; t < 3500; t++) {
              const seconds = t / ctx.sampleRate;
              samples[offset + t] += Math.sin(6.28 * seconds * (hz + t / 5)) * Math.exp(-seconds * 100) * 0.028;
            }
          }
        }
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.loop = true;
        source.connect(ctx.destination);
        source.start();
      }
      if (playing) await audio.current.suspend();
      else await audio.current.resume();
      setPlaying(!playing);
    } catch { setFailed(true); }
  }
  return <button className="rain" onClick={toggle} aria-label={failed ? t("音频不可用", "Audio unavailable") : t("窗外雨声", "Rain outside")}
    title={playing ? t("关掉雨声", "Turn rain off") : t("听听雨声", "Play rain")} disabled={failed} aria-pressed={playing}>
    <span aria-hidden="true"><i/><i/><i/><i/><i/></span>
  </button>;
}

export default function Header({ browse, start, onNote, onPanel, inCall }: {
  browse: () => void;
  start?: () => void;
  onPanel: () => void;
  inCall: boolean;
  onNote: (note: Note) => void;
}) {
  const { t, en, change } = useLanguage();
  const [notes, open] = useState(false);
  return <header className="site-header">
    <div className="nav-inner">
      <Link href={en ? "/en" : "/?lang=zh"} className="wordmark" aria-label={t("在场 · 首页", "Philosopher’s Café · Home")} onClick={start}>
        <Mark /><strong>{t("在场", "Café")}</strong>
      </Link>
      <nav aria-label={t("主导航", "Main navigation")}>
        {start && <button className="new" onClick={start} aria-label={t("新对话", "New chat")}><Icon name="pen"/><span>{t("新对话", "New chat")}</span></button>}
        <button onClick={browse}>{t("知识库", "Library")}</button>
        <button onClick={() => { onPanel(); open(true); }} aria-label={t("我的手记", "My notes")}>{t("手记", "Notes")}</button>
        <button className="language" lang={en ? "zh-CN" : "en"} disabled={inCall}
          title={inCall ? t("通话结束后切换语言", "Switch languages after the call") : t("切换到英文", "Switch to Chinese")}
          onClick={() => { onPanel(); change(en ? "zh" : "en"); }}>{en ? "中文" : "EN"}</button>
        <ArtDirectionControl rain={<Rain />}/>
      </nav>
    </div>
    {notes && <Notebook onClose={() => open(false)} onPick={onNote}/>}
  </header>;
}
