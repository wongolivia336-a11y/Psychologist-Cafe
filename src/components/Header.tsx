"use client";

import Link from "next/link";
import type { Note } from "@/lib/notes";
import { useEffect, useRef, useState } from "react";
import { Mark, Icon } from "./Icon";
import ArtDirectionControl from "./ArtDirectionControl";
import { Notebook } from "./Notebook";

function Rain() {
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
  return <button className="rain" onClick={toggle} aria-label={failed ? "音频不可用" : "窗外雨声"}
    title={playing ? "关掉雨声" : "听听雨声"} disabled={failed} aria-pressed={playing}>
    <span aria-hidden="true"><i/><i/><i/><i/><i/></span>
  </button>;
}

export default function Header({ browse, start, onNote }: {
  browse: () => void;
  start?: () => void;
  onNote: (note: Note) => void;
}) {
  const [notes, open] = useState(false);
  return <header className="site-header">
    <div className="nav-inner">
      <Link href="/" className="wordmark" aria-label="在场 · 首页" onClick={start}>
        <Mark /><strong>在场</strong>
      </Link>
      <nav aria-label="主导航">
        {start && <button className="new" onClick={start} aria-label="新对话"><Icon name="pen"/><span>新对话</span></button>}
        <button onClick={browse}><Icon name="book" size={19}/>知识库</button>
        <button onClick={() => open(true)} aria-label="我的手记"><Icon name="pin"/><span>手记</span></button>
        <span className="nav-split" />
        <Rain />
        <ArtDirectionControl/>
      </nav>
    </div>
    {notes && <Notebook onClose={() => open(false)} onPick={onNote}/>}
  </header>;
}
