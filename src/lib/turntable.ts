// Positions are unbounded seat indices, velocities are seats per second.
// Keep the whole revolutions until the animation ends, including reverse drags.
export function wrap(value: number, period: number) {
  return ((value % period) + period) % period;
}

export function distance(from: number, to: number, count: number) {
  return wrap(to - from + count / 2, count) - count / 2;
}

export function releaseSpeed(samples: { x: number; t: number }[], stride: number) {
  const last = samples.at(-1)!;
  const first = samples.find(s => last.t - s.t <= 95)!;
  const ms = last.t - first.t;
  if (ms < 8) return 0;
  const speed = 1000 * (first.x - last.x) / (stride * ms);
  return Math.max(-13, Math.min(13, speed));
}

// Solve friction and a critically damped spring analytically. Position and
// velocity agree at the handoff, even on a display that skips frames.
export function turn(from: number, speed: number, to?: number) {
  const friction = 5.4;
  const glide = to === undefined ? Math.max(0, Math.log(Math.abs(speed) / 2.1) / friction) : 0;
  const remaining = speed * Math.exp(-friction * glide);
  const join = from + (speed - remaining) / friction;
  const target = to ?? Math.round(join + remaining * .105);
  const offset = join - target;
  const rate = 15;
  const impulse = remaining + rate * offset;

  function position(seconds: number) {
    if (seconds < glide) return from + speed * (1 - Math.exp(-friction * seconds)) / friction;
    const t = seconds - glide;
    const error = (offset + impulse * t) * Math.exp(-rate * t);
    if (t > .85 || (t > .1 && Math.abs(error) < .001)) return target;
    return target + error;
  }
  return { target, position };
}
