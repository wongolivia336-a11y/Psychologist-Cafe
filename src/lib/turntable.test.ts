import { describe, expect, it } from "vitest";
import { distance, releaseSpeed, turn, wrap } from "./turntable";

describe("round table", () => {
  it("uses the short arc even after several revolutions", () => {
    expect(distance(15, 4, 5)).toBe(-1);
    expect(distance(-11, 0, 5)).toBe(1);
    expect(wrap(-11, 5)).toBe(4);
  });

  it("samples the last part of a throw and drops stale movement after a pause", () => {
    const samples = [{ x: 0, t: 0 }, { x: 250, t: 200 }, { x: 200, t: 250 }];
    expect(releaseSpeed(samples, 200)).toBe(5);
    expect(releaseSpeed([...samples, { x: 200, t: 400 }], 200)).toBe(0);
  });

  it("holds a light nudge and coasts further on faster releases in both directions", () => {
    expect(turn(.28, .2).target).toBe(0);
    expect(turn(.28, 3).target).toBe(1);
    expect(turn(.28, 12).target).toBe(2);
    expect(turn(-.28, -12).target).toBe(-2);
  });

  it("damps to the same exact stop at 30, 60 and 120 Hz", () => {
    for (const fps of [30, 60, 120]) {
      const path = turn(.1, 9);
      let x = .1;
      for (let f = 1; f <= fps * 1.5; f++) {
        const next = path.position(f / fps);
        expect(next).toBeGreaterThanOrEqual(x);
        expect(next).toBeLessThanOrEqual(path.target);
        x = next;
      }
      expect(x).toBe(path.target);
    }
  });

  it("allows the user to catch the dial and reverse it without a discontinuity", () => {
    const x = turn(0, 11).position(.08);
    const back = turn(x, -8);
    expect(back.position(0)).toBeCloseTo(x);
    expect(back.position(.05)).toBeLessThan(x);
    expect(back.position(2)).toBe(back.target);
  });
});
