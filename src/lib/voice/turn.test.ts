import { afterEach, describe, expect, it, vi } from "vitest";
import { collectTurn, splitSpeech } from "./turn";
import { createReader } from "./reader";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("spoken turns", () => {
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

  it("holds the unfinished tail, without reading formatting or bare punctuation", () => {
    expect(splitSpeech("“晚饭吃了吗？”\n**听**起来")).toEqual({ phrases: ["“晚饭吃了吗？”"], tail: "**听**起来" });
    expect(splitSpeech("**听**起来很香", true)).toEqual({ phrases: ["听起来很香"], tail: "" });
  });

  it("reads queued sentences in sequence and ignores callbacks after interruption", () => {
    vi.useFakeTimers();
    const spoken: SpeechSynthesisUtterance[] = [];
    const synth = { speak: (u: SpeechSynthesisUtterance) => spoken.push(u), getVoices: () => [], cancel: vi.fn() };
    vi.stubGlobal("window", { speechSynthesis: synth, setTimeout, clearTimeout });
    vi.stubGlobal("SpeechSynthesisUtterance", class { constructor(public text: string) {} });
    const drained = vi.fn();
    const reader = createReader(vi.fn(), vi.fn(), drained);
    reader.append("一。二");
    reader.append("。三", true);
    expect(spoken.map(u => u.text)).toEqual(["一。"]);
    spoken[0].onend!(new Event("end") as SpeechSynthesisEvent);
    expect(spoken.map(u => u.text)).toEqual(["一。", "二。"]);
    reader.stop();
    spoken[1].onend!(new Event("end") as SpeechSynthesisEvent);
    vi.runAllTimers();
    expect(spoken).toHaveLength(2);
    expect(synth.cancel).toHaveBeenCalledOnce();
    expect(drained).not.toHaveBeenCalled();
  });
});
