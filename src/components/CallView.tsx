import { useEffect, useRef, useState, type PointerEvent } from "react";
import { opening, type Guest } from "@/lib/guests";
import { voiceIds, voices, type Voice } from "@/lib/voice/voices";
import { Icon } from "./Icon";
import { InkTide } from "./InkTide";
import type { Call } from "./useVoiceCall";

function Timer({ since }: { since?: number }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!since) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [since]);
  const seconds = since ? Math.max(0, Math.floor((now - since) / 1000)) : 0;
  const digits = (n: number) => String(n).padStart(2, "0");
  return <time>{digits(Math.floor(seconds / 60))}:{digits(seconds % 60)}</time>;
}

function status(call: Call) {
  switch (call.phase) {
    case "connecting": return "连接麦克风…";
    case "loading": return "准备中文识别…";
    case "error": return "未接通";
    case "listening": return call.muted ? "已静音" : "在听";
    case "speaking": return call.device ? "设备朗读" : "正在说";
    case "thinking": return call.reply || !call.heard ? "准备声音…" : "想一想…";
  }
}

function Mute({ call }: { call: Call }) {
  return <button className="mic-switch" onClick={call.mute} disabled={!call.meter}
    aria-pressed={call.muted} title={call.muted ? "打开麦克风" : "静音"} aria-label={call.muted ? "打开麦克风" : "静音"}>
    <Icon name={call.muted ? "mute" : "mic"} size={22}/>
  </button>;
}

function End({ call }: { call: Call }) {
  return <button className="hangup" onClick={call.hangup} aria-label="挂断" title="挂断"><Icon name="hangup" size={25}/></button>;
}

export function MiniCall({ call }: { call: Call }) {
  const preview = call.error || (call.noAudio && "重试播放") || call.phrase || (call.phase === "listening" && !call.reply && call.heard);
  return <div className="mini-call">
    <button className="reopen" onClick={() => call.minimize(false)} aria-label="展开语音通话">
      <InkTide call={call}/>
      <Timer since={call.since}/>
      <span>{preview || status(call)}</span>
    </button>
    {call.phase === "speaking" || call.phase === "thinking"
      ? <button onClick={call.interrupt} aria-label="打断回复"><Icon name="stop"/></button>
      : call.noAudio ? <button onClick={() => call.replay()} aria-label="重试播放"><Icon name="speaker"/></button> : <Mute call={call}/>}
    <End call={call}/>
  </div>;
}

export function CallView({ call, guest, keyboard, error }: {
  call: Call; guest: Guest; keyboard: () => void; error: string;
}) {
  const sheet = useRef<HTMLDivElement>(null);
  const caption = useRef<HTMLParagraphElement>(null);
  const down = useRef<{ y: number; t: number; pointer: number } | null>(null);
  const speaking = call.phase === "speaking" || call.phase === "thinking";
  const failed = call.phase === "error";
  const { minimize } = call;
  const words = call.error || call.phrase || call.reply || call.heard || opening[guest.id].join("");
  useEffect(() => {
    sheet.current?.focus({ preventScroll: true });
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape" && !(event.target instanceof HTMLSelectElement)) minimize(true);
    }
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [minimize]);
  useEffect(() => {
    const el = caption.current!;
    el.scrollTop = call.phase === "listening" && call.reply ? 0 : el.scrollHeight;
  }, [words, call.phase, call.reply]);

  function release(e: PointerEvent<HTMLDivElement>) {
    const grip = down.current;
    if (!grip || grip.pointer !== e.pointerId) return;
    down.current = null;
    const dy = e.clientY - grip.y;
    const fast = dy / Math.max(1, e.timeStamp - grip.t) > .6;
    const close = e.type === "pointerup" && dy > (fast ? 48 : Math.min(142, innerHeight * .17));
    const el = e.currentTarget;
    el.style.removeProperty("translate");
    el.removeAttribute("data-pull");
    if (!close) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.motion === "reduced") {
      minimize(true);
      return;
    }
    const exit = el.animate([{ translate: "0 " + dy + "px" }, { translate: "0 102%" }],
      { duration: 230, easing: "cubic-bezier(.4,0,.45,1)", fill: "forwards" });
    exit.onfinish = () => { if (el.isConnected) minimize(true); };
  }

  return <div className="call-sheet" role="dialog" aria-modal="true" aria-label="语音通话" tabIndex={-1}
    ref={sheet} data-phase={call.phase} onPointerDown={e => {
      if (!e.isPrimary || e.button || (e.target as Element).closest("button,.subtitle,.pick-voice")) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      down.current = { y: e.clientY, t: e.timeStamp, pointer: e.pointerId };
    }} onPointerMove={e => {
      if (down.current?.pointer !== e.pointerId) return;
      const el = e.currentTarget;
      el.dataset.pull = "";
      el.style.translate = "0 " + Math.max(0, e.clientY - down.current.y) + "px";
    }} onPointerUp={release} onPointerCancel={release} onLostPointerCapture={release}>
    <div className="call-garden">
      <div className="call-top">
        <button onClick={() => minimize(true)} aria-label="收起语音通话" title="收起语音通话"><Icon name="down" size={24}/></button>
        <span className="grip"/>
        <Timer since={call.since}/>
      </div>
      <img className="call-print" src={"/assets/cafe/" + (guest.id === "all" ? "beauvoir" : guest.id) + ".webp"} alt="" draggable={false}/>
    </div>
    <div className="call-paper">
      <div className="voice-byline"><i>{guest.latin}</i><span role="status">{status(call)}</span></div>
      <div className="subtitles">
        {call.reply && call.heard && <div className="previous">{call.heard}</div>}
        <p className="subtitle" ref={caption} data-long={words.length > 31} aria-live="polite">{words}</p>
        {call.phase === "loading" && <small>首次使用会加载约 42 MB 的中文语音包</small>}
        {error && !failed && !call.pending && call.heard && !call.reply && <small>{error}</small>}
        {call.noAudio && <small role="alert">声音没放出来，可以点下方重播。</small>}
      </div>
      <InkTide call={call}/>
      <div className="voice-strip">
        {call.meter && <>
          <label className="pick-voice" title="更换声线">
            <Icon name="speaker" size={16}/>{voices[call.voice].name}<Icon name="down" size={14}/>
            <select aria-label="更换声线" value={call.voice}
              disabled={speaking || call.pending}
              onChange={event => call.replay(event.target.value as Voice)}>
              {voiceIds.map(id => <option key={id} value={id}>{voices[id].name}{voices[id].model === "kokoro" && " · 细腻"}</option>)}
            </select>
          </label>
          {!speaking && (call.pending ?
            <button onClick={call.submit}><Icon name="send" size={15}/>说完了</button> :
            <button onClick={() => call.replay()}><Icon name="reload" size={14}/>{call.reply || call.noAudio ? "重播" : "试听"}</button>)}
        </>}
      </div>
      <div className="call-actions">
        <button className="to-keys" title="打字" aria-label="打字" onClick={keyboard}><Icon name="keyboard" size={23}/></button>
        {failed ? <button className="reconnect" onClick={call.start}>重试</button>
          : speaking ? <button className="interrupt" onClick={call.interrupt} aria-label="打断回复"><Icon name="stop" size={25}/><span>打断</span></button>
          : <Mute call={call}/>}
        <End call={call}/>
      </div>
    </div>
  </div>;
}
