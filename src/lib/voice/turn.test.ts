import { afterEach, describe, expect, it, vi } from "vitest";
import { collectTurn, splitSpeech } from "./turn";
import { StreamingFilter } from "../safety";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("spoken turns", () => {
  it("releases a checked opening clause before the rest is generated", () => {
    const spoken = new StreamingFilter(true);
    expect(spoken.push("你又在等")).toBe("");
    const first = spoken.push("消息，连");
    expect(splitSpeech(first).phrases).toEqual(["你又在等消息，"]);
    expect(spoken.push("休息都要等吗？")).toBe("连休息都要等吗？");
    expect(spoken.push("那就加")).toBe("");
    expect(spoken.push("油，")).toBe("");
    expect(spoken.violations).toHaveLength(1);
    const typed = new StreamingFilter();
    expect(typed.push("你又在等消息，")).toBe("");
  });
  it("replaces partial results and leaves time for a breath", () => {
    vi.useFakeTimers();
    const preview = vi.fn(), send = vi.fn();
    const turn = collectTurn(preview, send);
    turn.update("我今天", false);
    turn.update("我今天一个人", false);
    turn.update("我今天一个人吃晚饭", true);
    vi.advanceTimersByTime(480);
    turn.update("突然", false);
    vi.advanceTimersByTime(2000);
    expect(send).not.toHaveBeenCalled();
    turn.update("突然很想回家", true);
    vi.advanceTimersByTime(600);
    expect(preview).toHaveBeenLastCalledWith("我今天一个人吃晚饭突然很想回家");
    expect(send).toHaveBeenCalledExactlyOnceWith("我今天一个人吃晚饭突然很想回家");
  });

  it("drops uncommitted speech on mute or hangup", () => {
    vi.useFakeTimers();
    const send = vi.fn();
    const turn = collectTurn(vi.fn(), send);
    turn.update("开头", true);
    turn.clear();
    vi.advanceTimersByTime(3000);
    expect(send).not.toHaveBeenCalled();
    turn.update("新的开始", true);
    turn.flush();
    vi.advanceTimersByTime(3000);
    expect(send).toHaveBeenCalledExactlyOnceWith("新的开始");
  });

  it("starts long replies at a natural pause and keeps short greetings whole", () => {
    const first = splitSpeech("你一个人吃饭的时候，突然");
    expect(first).toEqual({ phrases: ["你一个人吃饭的时候，"], tail: "突然" });
    expect(splitSpeech("我在听，慢慢说。", true).phrases).toEqual(["我在听，慢慢说。"]);
    const long = "字".repeat(301);
    const { phrases } = splitSpeech(long, true);
    expect(phrases.join("")).toBe(long);
    expect(phrases.every(line => line.length <= 120)).toBe(true);
  });

  it("holds the unfinished tail, without reading formatting or bare punctuation", () => {
    expect(splitSpeech("“晚饭吃了吗？”\n**听**起来")).toEqual({ phrases: ["“晚饭吃了吗？”"], tail: "**听**起来" });
    expect(splitSpeech("**听**起来很香", true)).toEqual({ phrases: ["听起来很香"], tail: "" });
  });
});
