"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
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
    <span className="nav-label">{failed ? "音频不可用" : "雨声"}</span>
  </button>;
}

export default function Header() {
  const pathname = usePathname();
  const [notes, open] = useState(false);
  return <header className="site-header">
    <div className="wrap nav-inner">
      <Link href="/" className="wordmark" aria-label="在场 · 回到咖啡馆">
        <Mark /><strong>在场</strong><i>Philosopher’s Café</i>
      </Link>
      <nav aria-label="主导航">
        {pathname !== "/" && <Link className="return" href="/"><Icon name="back" size={16}/>{pathname === "/notice" ? "返回" : "离席"}</Link>}
        <button onClick={() => open(true)} aria-label="我的手记"><Icon name="notes"/><span className="nav-label">我的手记</span></button>
        <Link className="about" href="/notice" aria-current={pathname === "/notice" ? "page" : undefined}>关于在场</Link>
        <span className="nav-split" />
        <Rain />
        <ArtDirectionControl/>
      </nav>
    </div>
    {notes && <Notebook onClose={() => open(false)}/>}
  </header>;
}
