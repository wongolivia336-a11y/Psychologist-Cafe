import { useEffect, useRef } from "react";
import type { Call } from "./useVoiceCall";

// Two offset halftone screens. The microphone envelope lifts the whole crest,
// frequency bands break it into ridges. Playback drives the second screen from the actual audio output.
export function InkTide({ call }: { call: Call }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const { mini, phase, muted } = call;
  const meter = phase === "speaking" ? call.playback : call.meter;
  useEffect(() => {
    const el = canvas.current!;
    const ink = el.getContext("2d");
    if (!ink) return;
    const context = ink;
    const wave = new Float32Array(meter?.fftSize ?? 0);
    const bins = new Uint8Array(meter?.frequencyBinCount ?? 0);
    const bandwidth = meter ? Math.min(bins.length - 4, 5700 * meter.fftSize / meter.context.sampleRate) : 0;
    const quiet = matchMedia("(prefers-reduced-motion: reduce)").matches ||
      document.documentElement.dataset.motion === "reduced";
    let width = 0, height = 0, frame = 0, last = -100, amp = 0;
    const observer = new ResizeObserver(([{ contentRect }]) => {
      width = contentRect.width;
      height = contentRect.height;
      const scale = Math.min(2, devicePixelRatio);
      el.width = Math.round(scale * width);
      el.height = Math.round(scale * height);
      context.setTransform(scale, 0, 0, scale, 0, 0);
    });
    observer.observe(el);
    const speaking = phase === "speaking";
    const live = phase === "listening" && !muted;
    const tone = speaking ? ["#10b48e", "#ed6298"] : ["#f775a9", "#009d80"];
    function draw(ms: number) {
      frame = requestAnimationFrame(draw);
      if (!width || !height || ms - last < (quiet ? 180 : 32)) return;
      last = ms;
      const t = quiet ? 0 : ms * .001;
      let level = 0;
      if ((live || speaking) && meter) {
        meter.getFloatTimeDomainData(wave);
        meter.getByteFrequencyData(bins);
        let sum = 0;
        for (const v of wave) sum += v * v;
        level = Math.min(1, Math.sqrt(Math.max(0, Math.sqrt(sum / wave.length) - .004) * 11));
      } else if (speaking) level = .42 + .12 * Math.sin(4 * t);
      amp += (level - amp) * (level > amp ? .5 : .17);
      const step = mini ? 3.2 : Math.max(5, Math.min(8, width / 148));
      const count = Math.floor(width / step);
      context.clearRect(0, 0, width, height);
      for (let layer = 0; layer < 2; layer++) {
        context.fillStyle = tone[layer];
        context.globalAlpha = layer ? .91 : .66;
        context.beginPath();
        for (let i = 0; i <= count; i++) {
          const u = i / count;
          const x = u * width + (1 - layer) * step * .46;
          const freq = bins[2 + Math.floor(Math.abs(u - .5) * bandwidth)] / 255 || 0;
          const fade = Math.sin(Math.PI * u) ** 1.5;
          const swell = Math.sin(u * 13 - t * 1.7 + 1.9 * layer) * .08 + Math.cos(u * 22 + 2 * t) * .04;
          const ridge = .54 + .24 * Math.cos(u * 17 + t * 3 + layer) + freq * .25;
          const lift = (live || speaking ? .24 : muted ? .06 : .14) + swell + amp * ridge;
          const top = height * Math.min(.97, .03 + fade * lift);
          const rows = Math.max(1, top / step);
          for (let j = 0; j < rows; j++) {
            const y = height - (j + .6 + .36 * layer) * step;
            const r = step * (.075 + fade * (.2 + amp * .08)) * Math.min(1, (rows - j) * .43);
            context.moveTo(x + r, y);
            context.arc(x, y, r, 0, 2 * Math.PI);
          }
          if (!mini && i % 3 === 0) {
            const drift = (t * (.24 + amp * .37) + i * .731) % 1;
            const y = height - top - drift * height * (.16 + amp * .22);
            const dx = x + Math.sin(i + t * 2) * drift * 10;
            const r = fade * (1 - drift) * step * (.24 + amp * .23);
            context.moveTo(dx + r, y);
            context.arc(dx, y, r, 0, 2 * Math.PI);
          }
        }
        context.fill();
      }
    }
    frame = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(frame); observer.disconnect(); };
  }, [meter, mini, phase, muted]);
  return <canvas className="ink-tide" aria-hidden="true" ref={canvas}/>;
}
