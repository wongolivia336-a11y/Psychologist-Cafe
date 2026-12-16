"use client";

import { useEffect, useRef, useState } from "react";
import { guestById, perspectives, viewLabel, type Guest } from "@/lib/guests";
import { drawQuestion, type Concept } from "@/lib/library";
import { recallNotes, rememberRequest, remember } from "@/lib/notes";
import { detectCrisis } from "@/lib/safety";
import { developPhoto, type Photo } from "@/lib/photo";
import { Icon } from "./Icon";
import Header from "./Header";
import { Thread } from "./Thread";
import { useConversation } from "./useConversation";
import { useNotebook } from "./Notebook";
import Library from "./Library";
import Objects, { type Keepsake } from "./Objects";

type Props = { initialView: Guest; cards: Concept[]; originalCount: number };

export default function Desk({ initialView, cards, originalCount }: Props) {
  const { guest, select, reset, lines, send, busy, stop, draft, write, error } = useConversation(initialView);
  const [browsing, browse] = useState(false);
  const [more, expand] = useState(false);
  const [picking, setPicking] = useState(false);
  const [quiet, setQuiet] = useState(false);
  const [memory, place] = useState<Keepsake | null>(null);
  const [photo, show] = useState<Photo | null>(null);
  const [uploading, setUploading] = useState(false);
  const [photoError, setPhotoError] = useState("");
  const [backup, backupDraft] = useState<{ text: string; view: Guest }>();
  const { notes, recall } = useNotebook();
  const [notice, notify] = useState("");
  const saveText = rememberRequest(draft);
  const [skipped, skip] = useState<string[]>([]);
  const matched = recall && draft.trim() && !saveText
    ? recallNotes(notes, guest.id, draft).filter(n => !skipped.includes(n.id) && n.text !== draft.trim()) : [];
  const file = useRef<HTMLInputElement>(null);
  const upload = useRef<AbortController | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const extra = useRef<HTMLDivElement>(null);
  const active = lines.length > 0;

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
      window.history.replaceState(null, "", location.pathname);
      input.current?.focus();
    }
  }, [notes, initialView, write]);
  useEffect(() => {
    const box = input.current;
    if (box) {
      box.style.height = "0";
      box.style.height = Math.min(box.scrollHeight, 160) + "px";
    }
  }, [draft, quiet, active]);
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
      const next = await developPhoto(image, controller.signal);
      if (!controller.signal.aborted) show(next);
    } catch (cause) {
      if (!controller.signal.aborted) setPhotoError(cause instanceof Error && !(cause instanceof DOMException)
        && !(cause instanceof TypeError) ? cause.message : "这张照片读取失败，请换一张。");
    } finally {
      upload.current = null;
      setUploading(false);
    }
  }

  function fill(value: string, view = guest) {
    if (busy) return;
    if (draft && !backup) backupDraft({ text: draft, view: guest });
    setQuiet(false);
    skip([]);
    select(view);
    write(value);
    requestAnimationFrame(() => input.current?.focus({ preventScroll: true }));
  }

  function submit() {
    if (busy || uploading || !draft.trim()) return;
    expand(false);
    notify("");
    if (saveText && detectCrisis(saveText).level !== "hard") {
      try {
        remember(guest.id, saveText);
        notify("已写入手记");
        write("");
        skip([]);
        backupDraft(undefined);
        input.current?.focus();
      } catch (cause) {
        notify(cause instanceof Error ? cause.message : "没有写入手记。");
      }
      return;
    }
    void send(draft, { memory, dish: photo?.dish, notes: matched.map(n => n.text) })
      .then(complete => { if (complete) { skip([]); backupDraft(undefined); } });
  }

  function start() {
    if (busy) return;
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

  return <div className={`desk ${active ? "active" : "home"}`}>
    <Header browse={() => browse(true)} start={(active || draft || quiet || memory || photo) && !busy ? start : undefined}
      onNote={note => fill(note.text, guestById(note.guest))}/>
    <main className={quiet ? "still" : "workspace"}>
      {(!active || quiet) && <picture>
        <source media="(max-width: 720px) and (orientation: portrait)" srcSet="/assets/walk-mobile.webp"/>
        <img className="landscape" src="/assets/walk.webp" alt="" fetchPriority="high"/>
      </picture>}
      {quiet ? <button className="secondary" onClick={() => setQuiet(false)}>继续对话 <Icon name="arrow"/></button> : <>
        {active ? <Thread lines={lines} busy={busy}/> : <div className="intro">
          <svg className="rising" viewBox="0 0 96 49" fill="none" aria-hidden="true">
            {Array.from({ length: 39 }, (_, i) => <path key={i} d={`M48 1v${i % 2 ? 20 : 31}`}
              transform={`rotate(${(i-19)*180/38} 48 48)`} stroke="currentColor" strokeWidth="1.2"/>)}
          </svg>
          <h1>此刻，你在想什么？</h1>
        </div>}
        <div className="compose column">
          {notice && <p className="hint" role="status">{notice}</p>}
          {(error || photoError) && <p role="alert">{photoError || error}</p>}
          <form onSubmit={event => { event.preventDefault(); submit(); }}>
            {!!matched.length && <div className="matches">
              <span>带上手记</span>
              {matched.map(n => <button key={n.id} type="button" title={n.text} aria-label={`本轮不带手记 ${n.text}`}
                onClick={() => skip(ids => [...ids, n.id])}>
                <Icon name="pin" size={13}/><span>{n.text}</span><Icon name="close" size={14}/>
              </button>)}
            </div>}
            {(memory || photo || uploading) && <div className="attachments">
              {memory && <button type="button" onClick={() => setPicking(true)} title={memory.label}>
                <Icon name="box" size={16}/>{memory.object}<Icon name="pen" size={13}/></button>}
              {photo && <button type="button" aria-label="收起照片" title={photo.dish.note ?? "收起照片"} onClick={() => show(null)}>
                <img src={photo.preview} alt="照片"/>{photo.dish.colors.slice(0, 2).join(" · ")}<Icon name="close" size={15}/></button>}
              {uploading && <button type="button" onClick={() => upload.current?.abort()}>正在读取，取消</button>}
            </div>}
            <textarea ref={input} aria-label="你的话" data-gramm="false" data-gramm_editor="false" rows={1} maxLength={3000} readOnly={busy}
              value={draft} placeholder={busy ? "正在回复…" : active ? "接着问，或换个话题…" : "写下一个念头，或随便问点什么…"}
              onChange={e => { write(e.target.value); backupDraft(undefined); }}
              onKeyDown={e => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) {
                  e.preventDefault();
                  submit();
                }
              }}/>
            <div className="tools">
              <div className="extras" ref={extra} onBlur={e => {
                if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget as Node)) expand(false);
              }}>
                <button type="button" aria-label="更多" className="plus" aria-expanded={more} disabled={busy}
                  onClick={() => expand(!more)}><Icon name="plus" size={20}/></button>
                {more && <div className="extra-actions">
                  <button type="button" disabled={uploading} onClick={() => { expand(false); file.current?.click(); }}><Icon name="photo"/>照片</button>
                  <button type="button" onClick={() => { expand(false); setPicking(true); }}><Icon name="box"/>物件</button>
                  <button type="button" onClick={() => { expand(false); setQuiet(true); }}><Icon name="coffee"/>静坐一会儿</button>
                </div>}
                <input hidden type="file" ref={file} accept="image/jpeg,image/png,image/webp,image/gif" onChange={event => {
                  const image = event.target.files?.[0];
                  if (image) void addPhoto(image);
                  event.currentTarget.value = "";
                }}/>
              </div>
              <label className="perspective">
                <Icon name="lens" size={18}/>{viewLabel(guest)}<Icon name="down" size={14}/>
                <select aria-label="选择视角" value={guest.id} disabled={busy} onChange={event => {
                  select(guestById(event.target.value)!); skip([]);
                }}>
                  {perspectives.map(view => <option key={view.id} value={view.id}>{viewLabel(view)}</option>)}
                </select>
              </label>
              {backup && !busy && <button type="button" className="undo" title="恢复原来的输入" aria-label="恢复原来的输入"
                onClick={() => { fill(backup.text, backup.view); backupDraft(undefined); }}><Icon name="undo" size={17}/></button>}
              <button type="button" className="random" disabled={busy} aria-label="随机一问" onClick={() => {
                const next = drawQuestion(cards, guest.id, draft);
                if (next) fill(next);
              }}><Icon name="shuffle" size={17}/><span>随机一问</span></button>
              {busy ? <button key="stop" type="button" className="send" aria-label="停止回复" onClick={stop}><Icon name="stop"/></button>
                : <button key="send" type="submit" className="send" aria-label="发送" disabled={!draft.trim() || uploading}><Icon name="send" size={21}/></button>}
            </div>
          </form>
        </div>
      </>}
    </main>
    {picking && <Objects current={memory} onChange={item => { place(item); setPicking(false); }} onClose={() => setPicking(false)}/>}
    {browsing && <Library cards={cards} originalCount={originalCount} onClose={() => browse(false)} onChoose={card => {
      browse(false);
      fill(card.question, guest.id === "all" ? guest : guestById(card.philosopher));
    }}/>}
  </div>;
}
