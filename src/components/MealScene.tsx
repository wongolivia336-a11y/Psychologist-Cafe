"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { Guest } from "@/lib/guests";
import type { Source } from "@/lib/ai/contract";
import { NOTE_LENGTH, recallNotes } from "@/lib/notes";
import { developPhoto, type Photo } from "@/lib/photo";
import { Icon } from "./Icon";
import { useConversation } from "./useConversation";
import { Notebook, useNotebook } from "./Notebook";
import { Reading } from "./Reading";
import { Receipt } from "./Receipt";
import Objects, { type Keepsake } from "./Objects";

export default function MealScene({ guest }: { guest: Guest }) {
  const params = useSearchParams();
  const topic = [1, 2].includes(Number(params.get("topic"))) ? Number(params.get("topic")) : 0;
  const noteId = params.get("note");
  const { lines, send, busy, stop, draft, write, error } = useConversation(guest, topic);
  const [memory, place] = useState<Keepsake | null>(null);
  const [photo, show] = useState<Photo | null>(null);
  const [uploading, setUploading] = useState(false);
  const [photoError, setPhotoError] = useState("");
  const [picking, setPicking] = useState(false);
  const [saving, save] = useState<string>();
  const [reading, read] = useState<Source[]>();
  const [quiet, setQuiet] = useState(false);
  const [receipt, openReceipt] = useState(false);
  const { notes, recall } = useNotebook();
  const [skipped, skip] = useState<string[]>([]);
  const matched = recall && draft.trim()
    ? recallNotes(notes, guest.id, draft).filter(n => !skipped.includes(n.id) && n.text !== draft.trim()) : [];
  const initialNote = notes.find(note => note.id === noteId && note.guest === guest.id);
  const brought = useRef<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const upload = useRef<AbortController | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const crisis = lines.at(-1)?.mode === "crisis";

  useEffect(() => () => upload.current?.abort(), []);
  useEffect(() => {
    if (initialNote && brought.current !== initialNote.id) {
      brought.current = initialNote.id;
      write(initialNote.text);
      input.current?.focus();
    }
  }, [initialNote, write]);
  useEffect(() => {
    const box = input.current;
    if (box) {
      box.style.height = "auto";
      box.style.height = Math.min(box.scrollHeight, 146) + "px";
    }
  }, [draft, quiet]);
  useEffect(() => {
    if (log.current && follow.current) log.current.scrollTop = log.current.scrollHeight;
  }, [lines, quiet]);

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

  function submit(value: string) {
    if (busy || uploading || crisis) return;
    follow.current = true;
    void send(value, { memory, dish: photo?.dish, notes: matched.map(n => n.text) })
      .then(complete => { if (complete) skip([]); });
  }

  const latest = lines.at(-1)?.sources ?? [];
  const opening = guest.openings[topic];
  const quotes = [opening, ...lines.filter(line => line.mode && !["crisis", "quiet"].includes(line.mode)).map(line => line.content)];
  const bookmark = (text: string) => <button className="icon bookmark" aria-label="写入手记"
    title="写入手记" onClick={() => save(text.slice(0, NOTE_LENGTH))}><Icon name="pin" size={16}/></button>;

  return <main className="meal-shell wrap" data-guest={guest.id}>
    <aside className="profile">
      <div className="profile-art">
        <span className="number">Nº {guest.number}</span>
        <div className="portrait"/>
      </div>
      <div className="byline"><h1>{guest.name}</h1><i>{guest.latin}</i>
        <p>{guest.years} &nbsp; / &nbsp; {guest.field}</p>
      </div>
      <button className="shelf" onClick={() => read(latest)} aria-label="桌边书页">
        <Icon name="book" size={21}/>
        <span>{guest.book}<small>{guest.grounding}</small></span>
        <Icon name="next" size={16}/>
      </button>
    </aside>

    {quiet ? <section className="still">
      <img src="/assets/window.webp" alt="窗边的书与咖啡"/>
      <h2>在这里坐一会儿。</h2>
      <button className="secondary" onClick={() => setQuiet(false)}>继续谈话 <Icon name="arrow"/></button>
    </section> : <section className="conversation">
      <div className="dialogue-head row">
        <span>桌边谈话 <i>À table</i></span>
        <div className="row">
          {quotes.length > 1 && !crisis && <button className="quiet" onClick={() => openReceipt(true)}><Icon name="ticket"/>小票</button>}
          <button className="quiet" disabled={busy || crisis} onClick={() => setQuiet(true)}><Icon name="coffee"/>静坐一会儿</button>
        </div>
      </div>
      <div className="conversation-scroll" ref={log} role="log" aria-label="谈话" aria-busy={busy} onScroll={event => {
        const el = event.currentTarget;
        follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
      }}>
        <article className="turn opening">
          <div className="speaker"><span>{guest.short}</span>{bookmark(opening)}</div>
          <p>{opening}</p>
        </article>
        {lines.map((line, i) => {
          const mine = line.role === "user";
          const safeToSave = line.mode !== "crisis" && lines[i + 1]?.mode !== "crisis" && (mine ? Boolean(lines[i + 1]?.mode) : Boolean(line.mode));
          return <article className={`turn ${mine ? "mine" : ""}`} key={i}>
            <div className="speaker"><span>{mine ? "我" : line.mode === "crisis" ? "在场" : guest.short}</span>
              {safeToSave && bookmark(line.content)}
            </div>
            {line.content ? <p>{line.content}</p> : <span className="waiting" aria-label="正在回复"><b/><b/><b/></span>}
            {!mine && <div className="margin-notes">
              {line.sources?.length ? <button onClick={() => read(line.sources)}>
                <Icon name="book" size={16}/>{line.sources.some(s => s.used) ? "参考书页" : "延伸阅读"} · {line.sources.length}
              </button> : null}
              {line.recalled ? <span>带入 {line.recalled} 条手记</span> : null}
              {line.mode === "local" && <span>本地演练</span>}
              {line.mode === "fallback" && <span>模型暂不可用 · 本地演练</span>}
            </div>}
          </article>;
        })}
      </div>
      {!crisis && <div className="compose">
        {!lines.length && !draft && !memory && !photo && <div className="starters">
          {guest.starters.map(text => <button key={text} onClick={() => {
            if (recall && recallNotes(notes, guest.id, text).length) {
              write(text);
              input.current?.focus();
            } else submit(text);
          }} disabled={uploading}>{text}</button>)}
        </div>}
        {(error || photoError) && <p role="alert">{photoError || error}</p>}
        <form onSubmit={event => { event.preventDefault(); submit(draft); }}>
          {!!matched.length && <div className="matches">
            <span>随这句带上</span>
            {matched.map(n => <button key={n.id} type="button" title={n.text} aria-label={`本轮不带手记 ${n.text}`}
              onClick={() => skip(ids => [...ids,n.id])}>
              <Icon name="pin" size={13}/><span>{n.text}</span><Icon name="close" size={14}/>
            </button>)}
          </div>}
          {(memory || photo || uploading) && <div className="attachments">
            {memory && <button type="button" onClick={() => setPicking(true)} title={memory.label}>
              <Icon name="box" size={16}/>{memory.object}<Icon name="pen" size={13}/></button>}
            {photo && <button type="button" aria-label="收起照片" title={photo.dish.note ?? "收起照片"} onClick={() => show(null)}>
              <img src={photo.preview} alt="桌边照片"/>{photo.dish.colors.slice(0, 2).join(" · ")}<Icon name="close" size={15}/></button>}
            {uploading && <button type="button" onClick={() => upload.current?.abort()}>正在看照片，取消</button>}
          </div>}
          <textarea ref={input} aria-label="你的话" rows={1} maxLength={3000} readOnly={busy}
            value={draft} placeholder={busy ? "正在听…" : `和${guest.short}聊聊…`}
            onChange={e => write(e.target.value)}
            onKeyDown={e => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) {
                e.preventDefault();
                submit(draft);
              }
            }}/>
          <div className="tools">
            <button type="button" onClick={() => setPicking(true)} disabled={busy}><Icon name="box"/>物件</button>
            <input hidden type="file" ref={file} accept="image/jpeg,image/png,image/webp,image/gif" onChange={event => {
              const image = event.target.files?.[0];
              if (image) void addPhoto(image);
              event.currentTarget.value = "";
            }}/>
            <button type="button" disabled={uploading || busy} onClick={() => file.current?.click()}>
              <Icon name="photo"/>照片
            </button>
            {busy ? <button key="stop" type="button" className="send" aria-label="停止回复" onClick={stop}><Icon name="stop"/></button>
              : <button key="send" type="submit" className="send" aria-label="发送" disabled={!draft.trim() || uploading}><Icon name="send" size={21}/></button>}
          </div>
        </form>
      </div>}
    </section>}
    {picking && <Objects current={memory} onChange={item => { place(item); setPicking(false); }} onClose={() => setPicking(false)}/>}
    {saving !== undefined && <Notebook draft={{ guest: guest.id, text: saving }} onClose={() => save(undefined)}/>}
    {reading && <Reading guest={guest} sources={reading} onClose={() => read(undefined)}/>}
    {receipt && <Receipt guest={guest} quotes={quotes} onClose={() => openReceipt(false)}/>}
  </main>;
}
