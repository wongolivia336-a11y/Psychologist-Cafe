import { useLanguage } from "./Language";
import { displayName } from "@/lib/locale";
import { useEffect, useRef, useState } from "react";
import type { Line } from "./useConversation";
import type { Source } from "@/lib/ai/contract";
import { guestById, type GuestId } from "@/lib/guests";
import { NOTE_LENGTH } from "@/lib/notes";
import { preferredVoice } from "@/lib/voice/voices";
import { usePlayback } from "./Voices";
import { Icon, Mark } from "./Icon";
import { Notebook } from "./Notebook";
import { Reading } from "./Reading";
import { Receipt } from "./Receipt";

export function Thread({ lines, pending, busy, pauseAudio }: { lines: Line[]; pending: string; busy: boolean; pauseAudio: boolean }) {
  const { t, en } = useLanguage();
  const playback = usePlayback();
  useEffect(() => { if (pauseAudio || busy) playback.stop(); }, [pauseAudio, busy]);
  const [saving, save] = useState<{ guest: GuestId; text: string }>();
  const [reading, read] = useState<Source[]>();
  const [receipt, print] = useState<Line>();
  const log = useRef<HTMLDivElement>(null);
  const follow = useRef(true);

  useEffect(() => {
    const el = log.current;
    if (el && follow.current) {
      follow.current = true;
      el.scrollTop = el.scrollHeight;
    }
  }, [lines, pending]);

  return <>
    <div className="thread" ref={log} role="log" aria-label={t("对话", "Conversation")} aria-busy={busy} onScroll={event => {
      const el = event.currentTarget;
      follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
    }}>
      <div className="column">
        {lines.map((line, i) => {
          const mine = line.role === "user";
          const mode = mine ? lines[i + 1]?.mode : line.mode;
          const personal = mode === "crisis" || mode === "quiet";
          const sources = line.sources;
          const cited = sources?.find(s => s.used);
          const guest = guestById(line.view)!;
          const bookmark = mode && !personal && <button className="icon bookmark" aria-label={t("写入手记", "Save to notes")}
            title={t("写入手记", "Save to notes")} onClick={() => save({ guest: line.view, text: line.content.slice(0, NOTE_LENGTH) })}>
            <Icon name="pin" size={16}/>
          </button>;
          return mine ? <article className="question" key={i}>
            <div className="author">{t("你", "You")}</div>
            <div className="own-line">{bookmark}<h2 className="bubble mine">{line.content}</h2></div>
          </article> : <article className="answer" key={i}>
            <div className="byline">
              <Mark/>{personal ? t("在场", "Café") : displayName(guest, en)}
              {mode === "local" && <span>{t("本地知识库", "Library")}</span>}
              {mode === "fallback" && <span>{t("模型暂不可用 · 本地知识库", "Model offline · Library")}</span>}
              {line.recalled ? <span>{en ? (line.recalled === 1 ? "1 note" : "2 notes") : `带入 ${line.recalled} 条手记`}</span> : null}
            </div>
            {line.content ? <p className="bubble theirs">{line.content}</p> : <span className="waiting bubble theirs" role="status" aria-label={t("正在回复", "Writing")}><b/><b/><b/></span>}
            {mode && !personal && <div className="answer-tools">
              {sources?.length ? <button className="source-link" onClick={() => read(sources)} aria-label={t("查看参考资料", "View sources")}>
                <Icon name="book" size={16}/><span>{cited ? cited.author + " · " + cited.section : t("延伸阅读", "Further reading")}</span>
                {sources.length > 1 && <small>+{sources.length - 1}</small>}<Icon name="next" size={13}/>
              </button> : null}
              {bookmark}
              {!pauseAudio && <button type="button" className="icon" disabled={busy}
                onClick={() => playback.play(String(i), line.content, preferredVoice(line.view, line.language === "en"))}
                aria-label={playback.active === String(i) ? t("停止朗读", "Stop playback") : t("朗读回复", "Read aloud")} title={t("朗读回复", "Read aloud")}>
                <Icon name={playback.active === String(i) ? "stop" : "speaker"} size={17}/>
              </button>}
              <button className="icon" title={t("带走小票", "Save a keepsake")} aria-label={t("小票", "Receipt")} onClick={() => print(line)}><Icon name="ticket" size={17}/></button>
            </div>}
          </article>;
        })}
        {pending && <article className="question" aria-label={t("正在转写", "Transcribing")}>
          <div className="author">{t("你", "You")}</div>
          <p className="bubble mine transcribing">{pending}</p>
        </article>}
        {playback.issue && <p role="alert">{playback.issue}</p>}
      </div>
    </div>
    {saving && <Notebook draft={saving} onClose={() => save(undefined)}/>}
    {reading && <Reading sources={reading} onClose={() => read(undefined)}/>}
    {receipt && <Receipt guest={guestById(receipt.view)!} quotes={[receipt.content]} onClose={() => print(undefined)}/>}
  </>;
}
