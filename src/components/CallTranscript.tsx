import { useLanguage } from "./Language";
import { displayName } from "@/lib/locale";
import { useEffect, useRef } from "react";
import { guestById, type Guest } from "@/lib/guests";
import { greetingFor } from "@/lib/voice/voices";
import type { Call } from "./useVoiceCall";
import type { Line } from "./useConversation";
import { Mark } from "./Icon";

type Props = {
  lines: Line[];
  guest: Guest;
  call: Pick<Call, "voice" | "pending" | "heard" | "phrase" | "reply" | "from" | "phase">;
  error: string;
};

// Committed turns come from the same log as the desk. Only the microphone's
// interim hypothesis belongs to this view. It never becomes a second message.
export function CallTranscript({ lines, guest, call, error }: Props) {
  const { t, en } = useLanguage();
  const log = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const autoPosition = useRef<number | null>(null);
  const turns = lines.slice(call.from);
  const tail = turns.at(-1);
  const failed = !!error && !!call.heard && !call.pending && !call.reply;
  const draft = call.pending || failed ? call.heard : "";
  const saying = call.phase === "speaking" ? call.phrase : "";

  useEffect(() => {
    const box = log.current;
    if (!box || !follow.current) return;
    const current = box.querySelector("mark");
    if (current) current.scrollIntoView({ block: "nearest" });
    else box.scrollTop = box.scrollHeight;
    // Following the spoken phrase can place us well above the growing tail.
    // That scroll must not be mistaken for a reader browsing earlier turns.
    autoPosition.current = box.scrollTop;
  }, [draft, tail, saying, failed]);

  return <div className="call-log" ref={log} role="log" aria-label={t("通话文字", "Call transcript")}
    onScroll={event => {
      const box = event.currentTarget;
      if (autoPosition.current !== null && Math.abs(box.scrollTop - autoPosition.current) < 1) return;
      autoPosition.current = null;
      follow.current = box.scrollHeight - box.clientHeight - box.scrollTop < 48;
    }}>
    <div className="call-turns">
      {!turns.length && !draft && <div className="call-line">
        <div className="author"><Mark/>{displayName(guest, en)}</div>
        <p className="bubble theirs">{greetingFor(call.voice)}</p>
      </div>}
      {turns.map((line, i) => {
        const mine = line.role === "user";
        const speaker = guestById(line.view) || guest;
        const words = line.content;
        const start = !mine && line === tail && saying ? words.indexOf(saying) : -1;
        return <div className="call-line" data-own={mine} key={i}>
          <div className="author">{mine ? t("你", "You") : <><Mark/>{displayName(speaker, en)}</>}</div>
          {words ? <p className={mine ? "bubble mine" : "bubble theirs"}>
            {start < 0 ? words : <>{words.slice(0, start)}<mark>{saying}</mark>{words.slice(start + saying.length)}</>}
          </p> : <span className="waiting bubble theirs" aria-label={t("正在回复", "Writing")}><b/><b/><b/></span>}
        </div>;
      })}
      {draft && <div className="call-line" data-own="true">
        <div className="author">{t("你", "You")}</div>
        <p className={"bubble mine" + (call.pending ? " transcribing" : "")}>{draft}</p>
      </div>}
      {failed && <small role="alert">{error}</small>}
    </div>
  </div>;
}
