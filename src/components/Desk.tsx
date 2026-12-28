"use client";

import { useLanguage } from "./Language";
import { englishNotes } from "@/lib/english-notes";
import { useEffect, useRef, useState } from "react";
import { guestById, type Guest } from "@/lib/guests";
import { drawQuestion, type Concept } from "@/lib/library";
import { changesTopic, asksPerspective } from "@/lib/ai/perspective";
import { recallNotes, rememberRequest, remember } from "@/lib/notes";
import { detectCrisis } from "@/lib/safety";
import { canDescribePhoto, developPhoto, type Photo } from "@/lib/photo";
import { Icon } from "./Icon";
import Header from "./Header";
import RoundTable from "./RoundTable";
import { VoiceShelf } from "./Voices";
import { useVoiceCall } from "./useVoiceCall";
import { CallView, MiniCall } from "./CallView";
import { useDictation } from "./useDictation";
import { Thread } from "./Thread";
import { useConversation } from "./useConversation";
import { useNotebook } from "./Notebook";
import Library from "./Library";
import Objects, { type Keepsake } from "./Objects";

type Props = { initialView: Guest; cards: Concept[]; originalCount: number };

export default function Desk({ initialView, cards, originalCount }: Props) {
  const { t, en } = useLanguage();
  const { guest, select, reset, lines, send, busy, stop, draft, write, error } = useConversation(initialView);
  const [browsing, browse] = useState(false);
  const [more, expand] = useState(false);
  const [shelf, setShelf] = useState(false);
  const [picking, setPicking] = useState(false);
  const [quiet, setQuiet] = useState(false);
  const [memory, place] = useState<Keepsake | null>(null);
  const [photo, show] = useState<Photo | null>(null);
  const [uploading, setUploading] = useState(false);
  const [photoError, setPhotoError] = useState("");
  const [backup, backupDraft] = useState<{ text: string; view: Guest }>();
  const { notes, recall } = useNotebook();
  const [notice, notify] = useState("");
  const voice = useDictation(draft, write, notify);
  const saveText = rememberRequest(draft);
  const [skipped, skip] = useState<string[]>([]);
  function matchNotes(text: string) {
    if (!recall || !text.trim() || rememberRequest(text) || asksPerspective(text)) return [];
    return recallNotes(notes, guest.id, text).filter(n => !skipped.includes(n.id) && n.text !== text.trim());
  }
  const matched = matchNotes(draft);
  function contextFor(words: string, relevant = matchNotes(words)) {
    if (changesTopic(words)) {
      upload.current?.abort();
      show(null);
      place(null);
      skip([]);
      return { notes: [] };
    }
    return { memory, dish: photo?.dish, notes: relevant.map(n => n.text) };
  }
  const call = useVoiceCall(guest.id, lines.length, (words, spoken, delta) => {
    const relevant = spoken ? matchNotes(words) : matched;
    return send(words, contextFor(words, relevant), { spoken, delta });
  }, stop);
  const pending = call.phase && call.pending ? call.heard : "";
  const active = lines.length > 0 || !!(call.phase && call.mini && pending);
  const fullScreen = !!call.phase && !call.mini;
  const file = useRef<HTMLInputElement>(null);
  const upload = useRef<AbortController | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const extra = useRef<HTMLDivElement>(null);

  useEffect(() => () => upload.current?.abort(), []);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => notify(""), 3200);
    return () => clearTimeout(timer);
  }, [notice]);
  useEffect(() => {
    const noteId = new URLSearchParams(location.search).get("note");
    if (!noteId || !notes.length) return;
    const note = notes.find(n => n.id === noteId && n.guest === initialView.id);
    if (note) {
      write(note.text);
      const url = new URL(location.href);
      url.searchParams.delete("note");
      window.history.replaceState(window.history.state, "", url);
      input.current?.focus();
    }
  }, [notes, initialView, write]);
  useEffect(() => {
    const box = input.current;
    if (!box) return;
    const fit = () => {
      box.style.height = "0";
      box.style.height = Math.min(box.scrollHeight + 1, 160) + "px";
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [draft, quiet, active, voice.listening, backup, busy]);
  useEffect(() => {
    if (!more) return;
    const outside = (event: PointerEvent) => {
      if (!extra.current?.contains(event.target as Node)) expand(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") { expand(false); extra.current?.querySelector("button")?.focus(); }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", escape); };
  }, [more]);

  async function addPhoto(image: File) {
    if (upload.current) return;
    const controller = new AbortController();
    upload.current = controller;
    setPhotoError("");
    setUploading(true);
    try {
      const next = await developPhoto(image, controller.signal, en);
      if (!controller.signal.aborted) show(next);
    } catch (cause) {
      if (!controller.signal.aborted) setPhotoError(!en && cause instanceof Error && !(cause instanceof DOMException)
        && !(cause instanceof TypeError) ? cause.message : t("这张照片读取失败，请换一张。", "Couldn’t open this photo. Try another one."));
    } finally {
      upload.current = null;
      setUploading(false);
    }
  }

  function fill(value: string, view = guest) {
    if (busy) return;
    voice.cancel();
    if (!backup) backupDraft({ text: draft, view: guest });
    setQuiet(false);
    skip([]);
    if (view.id !== guest.id) call.hangup();
    select(view);
    write(value);
    requestAnimationFrame(() => input.current?.focus({ preventScroll: true }));
  }

  function submit() {
    if (busy || voice.listening || uploading || !draft.trim()) return;
    expand(false);
    notify("");
    if (saveText && detectCrisis(saveText).level !== "hard") {
      try {
        remember(guest.id, saveText);
        notify(t("已写入手记", "Note saved"));
        write("");
        skip([]);
        backupDraft(undefined);
        input.current?.focus();
      } catch (cause) {
        notify(!en && cause instanceof Error ? cause.message : t("没有写入手记。", "Couldn’t save this note."));
      }
      return;
    }
    const turn = call.phase && call.meter ? call.type(draft)
      : send(draft, contextFor(draft, matched));
    void turn?.then(complete => { if (complete) { skip([]); backupDraft(undefined); } });
  }

  function start() {
    if (busy) return;
    voice.cancel();
    call.hangup();
    reset();
    upload.current?.abort();
    show(null);
    place(null);
    skip([]);
    backupDraft(undefined);
    setQuiet(false);
    setPhotoError("");
    requestAnimationFrame(() => input.current?.focus({ preventScroll: true }));
  }

  return <div lang={en ? "en" : "zh-CN"} className={`desk ${active && !quiet ? "active" : "home"}`}>
    <div inert={fullScreen} className="table-page">
      <Header browse={() => { voice.cancel(); browse(true); }} start={(active || draft || quiet || memory || photo || voice.listening || call.phase) && !busy ? start : undefined}
        inCall={!!call.phase} onPanel={voice.cancel} onNote={note => fill(note.text, guestById(note.guest))}/>
      <main className="workspace">
        <RoundTable guest={guest} choose={view => { select(view); skip([]); }} busy={busy || voice.listening || !!call.phase}
          active={active} quiet={quiet}>
          {quiet ? <button className="secondary resume" onClick={() => setQuiet(false)}>{t("继续对话", "Resume")} <Icon name="arrow"/></button> : <>
            {active && <Thread lines={lines} pending={pending} busy={busy} pauseAudio={!!call.phase || shelf || voice.listening}/>}
            <div className="compose column">
              {call.phase && call.mini && <MiniCall call={call}/>}
              {notice && <p className="hint" role="status">{notice}</p>}
              {(error || photoError) && <p role="alert">{photoError || error}</p>}
              <form data-voice={voice.listening} onSubmit={event => { event.preventDefault(); submit(); }}>
                {!!matched.length && <div className="matches">
                  <span>{t("带上手记", "With notes")}</span>
                  {matched.map(n => <button key={n.id} type="button" title={n.text} aria-label={t("本轮不带手记 ", "Leave out this note ") + n.text}
                    onClick={() => skip(ids => [...ids, n.id])}>
                    <Icon name="pin" size={13}/><span>{n.text}</span><Icon name="close" size={14}/>
                  </button>)}
                </div>}
                {(memory || photo || uploading) && <div className="attachments">
                  {memory && <button type="button" onClick={() => setPicking(true)} title={memory.label}>
                    <Icon name="box" size={16}/>{memory.object}<Icon name="pen" size={13}/></button>}
                  {photo && <button type="button" aria-label={t("收起照片", "Remove photo")} title={photo.dish.note ?? t("收起照片", "Remove photo")} onClick={() => show(null)}>
                    <img src={photo.preview} alt={t("照片", "Photo")}/>{photo.dish.colors.slice(0, 2).join(" · ")}<Icon name="close" size={15}/></button>}
                  {uploading && <button type="button" onClick={() => upload.current?.abort()}>{t("正在读取，取消", "Loading · Cancel")}</button>}
                </div>}
                <div className="entry-line">
                  <textarea ref={input} aria-label={t("你的话", "Your message")} data-gramm="false" data-gramm_editor="false" rows={1} maxLength={3000} readOnly={(busy && !call.phase) || voice.listening}
                    value={draft} placeholder={busy && !call.phase ? t("正在回复…", "Writing…") : voice.listening ? t("在听…", "Listening…") : active ? t("接着说…", "Go on…") : t("今天，想聊点什么？", "What’s on your mind?")}
                    onChange={e => { write(e.target.value); backupDraft(undefined); }}
                    onKeyDown={e => {
                      if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) {
                        e.preventDefault();
                        submit();
                      }
                    }}/>
                  {voice.listening ? <div className="voice-tools">
                    <button type="button" aria-label={t("取消听写", "Cancel dictation")} onClick={voice.undo}><Icon name="close" size={21}/></button>
                    <span className="sound" data-speaking={voice.speaking} role="status" aria-label={t("正在听写", "Dictating")}>
                      {Array.from({ length: 25 }, (_, i) => <i key={i} style={{ animationDelay: -i * .18 + "s",
                        height: (4 + Math.sin(i * Math.PI / 24) * (15 + 8 * Math.cos(i * 4))) + "px" }}/>)}
                    </span>
                    <button type="button" className="send" aria-label={t("结束听写", "Finish dictation")} onClick={voice.finish}><Icon name="check" size={24}/></button>
                  </div> : <div className="tools">
                    <div className="extras" ref={extra} onBlur={e => {
                      if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget as Node)) expand(false);
                    }}>
                      <button type="button" aria-label={t("更多", "More")} className="plus" aria-expanded={more} disabled={busy}
                        onClick={() => expand(!more)}><Icon name="plus" size={20}/></button>
                      {more && <div className="extra-actions">
                        <button type="button" disabled={uploading} onClick={() => { expand(false); file.current?.click(); }}><Icon name="photo"/>{canDescribePhoto ? t("上传识图", "Upload to describe") : t("照片取色", "Photo colors")}</button>
                        <button type="button" onClick={() => { expand(false); setPicking(true); }}><Icon name="box"/>{t("物件", "Object")}</button>
                        {!call.phase && <>
                          <button type="button" onClick={() => { expand(false); setShelf(true); }}><Icon name="speaker"/>{t("试听声线", "Voices")}</button>
                          <button type="button" onClick={() => { expand(false); voice.start(); }}><Icon name="mic"/>{t("听写", "Dictate")}</button>
                          <button type="button" onClick={() => { expand(false); setQuiet(true); }}><Icon name="coffee"/>{t("静坐一会儿", "Sit quietly")}</button>
                        </>}
                      </div>}
                      <input hidden type="file" ref={file} accept="image/jpeg,image/png,image/webp,image/gif" onChange={event => {
                        const image = event.target.files?.[0];
                        if (image) void addPhoto(image);
                        event.currentTarget.value = "";
                      }}/>
                    </div>
                    {backup && !busy && <button type="button" className="undo" title={t("恢复原来的输入", "Restore draft")} aria-label={t("恢复原来的输入", "Restore draft")}
                      onClick={() => { fill(backup.text, backup.view); backupDraft(undefined); }}><Icon name="undo" size={17}/></button>}
                    <button type="button" className="random" title={t("随机一问", "Surprise me")} disabled={busy} aria-label={t("随机一问", "Surprise me")} onClick={() => {
                      const options = en ? cards.map(c => ({ ...c, question: englishNotes[c.section]?.question ?? c.question })) : cards;
                      const next = drawQuestion(options, guest.id, draft);
                      if (next) fill(next);
                    }}><Icon name="shuffle" size={22}/></button>
                    {draft.trim() && !call.phase && !busy && <button type="button" title={t("开始语音通话", "Start voice call")} aria-label={t("开始语音通话", "Start voice call")}
                      disabled={uploading} onClick={call.start}><Icon name="wave" size={22}/></button>}
                    <div className="stub">
                      {busy ? <button key="stop" type="button" className="send" aria-label={t("停止回复", "Stop reply")}
                        onClick={call.phase === "thinking" || call.phase === "speaking" ? call.interrupt : stop}><Icon name="stop"/></button>
                        : !draft.trim() && !call.phase
                          ? <button type="button" key="call" className="send dial" aria-label={t("开始语音通话", "Start voice call")} title={t("开始语音通话", "Start voice call")}
                            disabled={uploading} onClick={() => { expand(false); notify(""); call.start(); }}>
                            <Icon name="wave" size={24}/><span>{t("语音聊", "Talk")}</span>
                          </button>
                          : <button key="send" type="submit" className="send" aria-label={saveText ? t("写入手记", "Save note") : t("发送", "Send")} disabled={!draft.trim() || uploading}><Icon name="send" size={21}/></button>}
                    </div>
                  </div>}
                </div>
              </form>
            </div>
          </>}
        </RoundTable>
      </main>
      {shelf && <VoiceShelf seat={guest} close={() => setShelf(false)}/>}
      {picking && <Objects current={memory} onChange={item => { place(item); setPicking(false); }} onClose={() => setPicking(false)}/>}
      {browsing && <Library cards={cards} originalCount={originalCount} onClose={() => browse(false)} onChoose={card => {
        browse(false);
        fill(card.question, guest.id === "all" ? guest : guestById(card.philosopher));
      }}/>}
    </div>
    {call.phase && !call.mini && <CallView lines={lines} guest={guest} call={call} error={error} keyboard={() => {
      if (call.phase === "error") call.hangup();
      else call.minimize(true);
      requestAnimationFrame(() => input.current?.focus());
    }}/>}
  </div>;
}
