import { useLanguage } from "./Language";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import type { Guest } from "@/lib/guests";
import { CallTranscript } from "./CallTranscript";
import type { Line } from "./useConversation";
import { availableVoices, voices, type Voice } from "@/lib/voice/voices";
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

function status(call: Call, t: ReturnType<typeof useLanguage>["t"]) {
  switch (call.phase) {
    case "connecting": return t("连接麦克风…", "Connecting…");
    case "loading": return t("准备中文识别…", "Loading English…");
    case "error": return t("未接通", "Disconnected");
    case "listening": return call.muted ? t("已静音", "Muted") : t("在听", "Listening");
    case "speaking": return call.device ? t("设备朗读", "Device voice") : t("正在说", "Speaking");
    case "thinking": return call.reply || !call.heard ? t("准备声音…", "Preparing audio…") : t("想一想…", "Thinking…");
  }
}

function Mute({ call }: { call: Call }) {
  const { t } = useLanguage();
  return <button className="mic-switch" onClick={call.mute} disabled={!call.meter}
    aria-pressed={call.muted} title={call.muted ? t("打开麦克风", "Unmute") : t("静音", "Mute")} aria-label={call.muted ? t("打开麦克风", "Unmute") : t("静音", "Mute")}>
    <Icon name={call.muted ? "mute" : "mic"} size={22}/>
  </button>;
}

function End({ call }: { call: Call }) {
  const { t } = useLanguage();
  return <button className="hangup" onClick={call.hangup} aria-label={t("挂断", "End call")} title={t("挂断", "End call")}><Icon name="hangup" size={25}/></button>;
}

export function MiniCall({ call }: { call: Call }) {
  const { t } = useLanguage();
  const preview = call.error || (call.noAudio && t("重试播放", "Try audio again")) || call.phrase || (call.phase === "listening" && !call.reply && call.heard);
  return <div className="mini-call">
    <button className="reopen" onClick={() => call.minimize(false)} aria-label={t("展开语音通话", "Expand call")}>
      <InkTide call={call}/>
      <Timer since={call.since}/>
      <span>{preview || status(call, t)}</span>
    </button>
    {(call.phase === "speaking" || call.phase === "thinking") && <Mute call={call}/>}
    {call.phase === "speaking" || call.phase === "thinking"
      ? <button onClick={call.interrupt} aria-label={t("打断回复", "Interrupt reply")}><Icon name="stop"/></button>
      : call.noAudio ? <button onClick={() => call.replay()} aria-label={t("重试播放", "Try audio again")}><Icon name="speaker"/></button> : <Mute call={call}/>}
    <End call={call}/>
  </div>;
}

export function CallView({ call, lines, guest, keyboard, error }: {
  lines: Line[];
  call: Call; guest: Guest; keyboard: () => void; error: string;
}) {
  const { t, en } = useLanguage();
  const sheet = useRef<HTMLDivElement>(null);
  const down = useRef<{ y: number; t: number; pointer: number } | null>(null);
  const speaking = call.phase === "speaking" || call.phase === "thinking";
  const failed = call.phase === "error";
  const { minimize } = call;
  useEffect(() => {
    sheet.current?.focus({ preventScroll: true });
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape" && !(event.target instanceof HTMLSelectElement)) minimize(true);
    }
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [minimize]);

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

  return <div className="call-sheet" role="dialog" aria-modal="true" aria-label={t("语音通话", "Voice call")} tabIndex={-1}
    ref={sheet} data-phase={call.phase} onPointerDown={e => {
      if (!e.isPrimary || e.button || (e.target as Element).closest("button,.call-log,.pick-voice")) return;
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
        <button onClick={() => minimize(true)} aria-label={t("收起语音通话", "Minimise call")} title={t("收起语音通话", "Minimise call")}><Icon name="down" size={24}/></button>
        <span className="grip"/>
        <Timer since={call.since}/>
      </div>
      {guest.id === "all"
        ? <img className="call-still" src="/assets/cafe/coffee.webp" alt="" draggable={false}/>
        : <img className="call-print" src={"/assets/cafe/" + guest.id + ".webp"} alt="" draggable={false}/>}
    </div>
    <div className="call-paper">
      <div className="voice-byline"><i>{guest.latin}</i><span role="status">{status(call, t)}</span></div>
      {call.meter ? <CallTranscript call={call} lines={lines} guest={guest} error={error}/>
        : <div className="subtitles">
          {failed && <p role="alert">{call.error}</p>}
          {call.phase === "loading" && <small>{t("首次使用会加载约 42 MB 的中文语音包", "The first call loads about 41 MB of English speech data.")}</small>}
        </div>}
      {call.noAudio && <small role="alert">{t("声音没放出来，可以点下方重播。", "Couldn’t play audio. Tap replay to try again.")}</small>}
      <InkTide call={call}/>
      <div className="voice-strip">
        {call.meter && <>
          <label className="pick-voice" title={t("更换声线", "Change voice")}>
            <Icon name="speaker" size={16}/>{voices[call.voice].name}<Icon name="down" size={14}/>
            <select aria-label={t("更换声线", "Change voice")} value={call.voice}
              disabled={speaking || call.pending}
              onChange={event => call.replay(event.target.value as Voice)}>
              {availableVoices(en).map(id => <option key={id} value={id}>{voices[id].name}{voices[id].model === "kokoro" && t(" · 细腻", " · Soft")}</option>)}
            </select>
          </label>
          {speaking && <Mute call={call}/>}
          {!speaking && (call.pending ?
            <button onClick={call.submit}><Icon name="send" size={15}/>{t("说完了", "Send")}</button> :
            <button onClick={() => call.replay()}><Icon name="reload" size={14}/>{call.reply || call.noAudio ? t("重播", "Replay") : t("试听", "Listen")}</button>)}
        </>}
      </div>
      <div className="call-actions">
        <button className="to-keys" title={t("打字", "Type")} aria-label={t("打字", "Type")} onClick={keyboard}><Icon name="keyboard" size={23}/></button>
        {failed ? <button className="reconnect" onClick={call.start}>{t("重试", "Retry")}</button>
          : speaking ? <button className="interrupt" onClick={call.interrupt} aria-label={t("打断回复", "Interrupt reply")}><Icon name="stop" size={25}/><span>{t("打断", "Interrupt")}</span></button>
          : <Mute call={call}/>}
        <End call={call}/>
      </div>
    </div>
  </div>;
}
