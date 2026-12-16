import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import { distance, releaseSpeed, turn, wrap } from "@/lib/turntable";

interface Grip {
  id: number;
  origin: number;
  start: number;
  stride: number;
  samples: { x: number; t: number }[];
  moved: boolean;
}

const reduced = () => document.documentElement.dataset.motion === "reduced";

export function useTurntable(index: number, count: number, locked: boolean, choose: (i: number) => void) {
  const [phase, render] = useState(index);
  const [moving, setMoving] = useState(false);
  const position = useRef(index);
  const target = useRef(index);
  const grip = useRef<Grip | null>(null);
  const frame = useRef(0);
  const wheelEnd = useRef<number | undefined>(undefined);
  const suppressClick = useRef(false);
  const surface = useRef<HTMLDivElement>(null);

  function draw(value: number) {
    position.current = value;
    render(value);
  }

  function cancel() {
    cancelAnimationFrame(frame.current);
    clearTimeout(wheelEnd.current);
  }

  function settle(speed = 0, stop?: number) {
    cancel();
    const path = turn(position.current, reduced() ? 0 : speed, stop);
    target.current = path.target;
    const start = performance.now();
    function step(now: number) {
      const x = reduced() ? path.target : path.position(Math.max(0, now - start) / 1000);
      draw(x);
      if (x === path.target) {
        setMoving(false);
        choose(wrap(x, count));
      } else {
        frame.current = requestAnimationFrame(step);
      }
    }
    setMoving(true);
    step(start);
  }

  function catchDial() {
    if (!moving || locked || grip.current) return;
    cancel();
    const nearest = wrap(Math.round(position.current), count);
    draw(nearest);
    target.current = nearest;
    setMoving(false);
    choose(nearest);
  }

  function advance(by: number) {
    if (locked || grip.current) return;
    settle(0, target.current + by);
  }

  // Selections from the library, restored drafts and incoming replies take precedence.
  useLayoutEffect(() => {
    cancel();
    grip.current = null;
    target.current = index;
    draw(index);
    setMoving(false);
    return cancel;
  }, [index, locked]);

  function press(e: PointerEvent<HTMLDivElement>) {
    if (locked || !e.isPrimary || e.button !== 0) return;
    suppressClick.current = false;
    if ((e.target as Element).closest(".compose")) return catchDial();
    if ((e.target as Element).closest("button:not([data-drag]),select,input,textarea,a,.thread")) return;
    cancel();
    const hit = (e.target as Element).closest("button[data-drag]") ?? e.currentTarget;
    hit.setPointerCapture(e.pointerId);
    grip.current = {
      id: e.pointerId, start: e.clientX, origin: position.current,
      stride: Math.min(340, Math.max(108, e.currentTarget.clientWidth * .18)),
      samples: [{ x: e.clientX, t: e.timeStamp }], moved: false,
    };
  }

  function move(e: PointerEvent<HTMLDivElement>) {
    const g = grip.current;
    if (!g || e.pointerId !== g.id) return;
    const dx = g.start - e.clientX;
    if (!g.moved) {
      if (Math.abs(dx) < 5) return;
      g.moved = true;
      suppressClick.current = true;
      setMoving(true);
    }
    g.samples.push({ x: e.clientX, t: e.timeStamp });
    while (g.samples.length > 2 && e.timeStamp - g.samples[0].t > 100) g.samples.shift();
    draw(g.origin + dx / g.stride);
  }

  function release(e: PointerEvent<HTMLDivElement>) {
    const g = grip.current;
    if (!g || g.id !== e.pointerId) return;
    grip.current = null;
    if (g.moved && e.type === "pointerup") {
      g.samples.push({ x: e.clientX, t: e.timeStamp });
      settle(releaseSpeed(g.samples, g.stride));
    } else if (g.moved || position.current !== target.current) settle();
  }

  useEffect(() => {
    const node = surface.current!;
    function wheel(e: WheelEvent) {
      if (locked || grip.current || e.ctrlKey || (e.target as Element).closest(".thread,.compose")) return;
      const dx = e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX;
      if (!dx || (!e.shiftKey && Math.abs(dx) < Math.abs(e.deltaY))) return;
      e.preventDefault();
      cancel();
      const factor = e.deltaMode === 1 ? 16 : 1;
      const delta = dx * factor / Math.max(180, node.clientWidth * .22);
      setMoving(true);
      draw(position.current + delta);
      wheelEnd.current = window.setTimeout(() => settle(), 100);
    }
    function keyboard(e: KeyboardEvent) {
      if (locked || e.altKey || e.metaKey || e.ctrlKey || document.querySelector("dialog[open]")) return;
      if (e.target !== document.body && (!(e.target instanceof Element) ||
        !node.contains(e.target) || e.target.closest("select,input,textarea,.thread"))) return;
      if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        e.preventDefault();
        advance(e.key === "ArrowRight" ? 1 : -1);
      }
    }
    node.addEventListener("wheel", wheel, { passive: false });
    window.addEventListener("keydown", keyboard);
    return () => {
      node.removeEventListener("wheel", wheel);
      window.removeEventListener("keydown", keyboard);
    };
  }, [index, count, locked]);

  return {
    phase, moving, advance,
    seek: (i: number) => {
      if (!locked && !grip.current) settle(0, Math.round(position.current + distance(position.current, i, count)));
    },
    bind: {
      ref: surface, onPointerDown: press, onPointerMove: move, onPointerUp: release,
      onFocusCapture(e: React.FocusEvent) {
        if ((e.target as Element).closest(".compose")) catchDial();
      },
      onPointerCancel: release, onLostPointerCapture: release,
      onClickCapture(e: React.MouseEvent) {
        if (suppressClick.current && e.detail) {
          e.preventDefault();
          e.stopPropagation();
          suppressClick.current = false;
        }
      },
    },
  };
}
