"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { guestById, type GuestId } from "@/lib/guests";
import { loadNotebook, updateNotebook, watchNotebook, NOTE_LENGTH, NOTE_LIMIT, type Note } from "@/lib/notes";
import { detectCrisis } from "@/lib/safety";
import { Icon } from "./Icon";
import Dialog from "./Dialog";

export function useNotebook() {
  const [state, set] = useState<ReturnType<typeof loadNotebook>>({ notes: [], recall: true, available: true });
  useEffect(() => {
    const refresh = () => set(loadNotebook());
    refresh();
    return watchNotebook(refresh);
  }, []);
  return state;
}

type Editor = { guest: GuestId; text: string; id?: string };
export function Notebook({ onClose, draft }: { onClose: () => void; draft?: Editor }) {
  const { notes, recall, available } = useNotebook();
  const [editing, edit] = useState(draft);
  const [deleting, remove] = useState("");
  const [error, setError] = useState("");

  function change(data: { notes: Note[] } | { recall: boolean }) {
    try {
      updateNotebook(data);
      setError("");
      return true;
    } catch {
      setError("此浏览器暂时无法写入手记。");
      return false;
    }
  }

  function save() {
    if (!editing) return;
    const text = editing.text.trim();
    if (!text) return;
    if (detectCrisis(text).level === "hard") return setError("这段话留在本次对话里。");
    if (!editing.id && notes.length >= NOTE_LIMIT) return setError("手记已满，可以先删掉不再需要的内容。");
    const entry = { ...editing, text, id: editing.id ?? crypto.randomUUID(), savedAt: Date.now() };
    if (change({ notes: [entry, ...notes.filter(n => n.id !== editing.id)] })) {
      if (draft) onClose();
      else edit(undefined);
    }
  }

  return <Dialog sheet title={editing ? "写入手记" : "我的手记"} onClose={onClose}>
    <p className="hint">仅保存在这台设备的浏览器里。开启回忆后，每次发言会带上同桌最相关的至多两条手记。</p>
    <label className="switch-row">允许同桌回忆
      <input type="checkbox" checked={recall} disabled={!available} onChange={() => change({ recall: !recall })} />
    </label>
    {(!available || error) && <p role="alert">{error || "此浏览器暂时无法读取手记。"}</p>}
    {editing ? <div className="editor">
      <h3>{guestById(editing.guest)?.name}</h3>
      <textarea rows={6} aria-label="手记内容" maxLength={NOTE_LENGTH} value={editing.text}
        onChange={e => edit({ ...editing, text: e.target.value })} />
      <div className="actions">
        <button className="secondary" onClick={() => draft ? onClose() : edit(undefined)}>取消</button>
        <button className="primary" disabled={!available || !editing.text.trim()} onClick={save}>保存手记</button>
      </div>
    </div> : notes.length ? notes.map(note => <article className="note" key={note.id}>
      <div className="row"><strong>{guestById(note.guest)?.name}</strong>
        <small>{new Date(note.savedAt).toLocaleDateString("zh-CN")}</small></div>
      <p>{note.text}</p>
      <div className="actions">
        {deleting === note.id ? <>
          <button onClick={() => remove("")}>取消</button>
          <button className="danger" onClick={() => change({ notes: notes.filter(n => n.id !== note.id) })}>确认删除</button>
        </> : <>
          <Link className="small-link" href={`/table/${note.guest}?note=${encodeURIComponent(note.id)}`} onClick={onClose}>从这里聊 <Icon name="arrow" size={15}/></Link>
          <button aria-label="编辑手记" className="icon" onClick={() => edit(note)}><Icon name="pen"/></button>
          <button aria-label="删除手记" className="icon" onClick={() => remove(note.id)}><Icon name="trash"/></button>
        </>}
      </div>
    </article>) : <div className="empty">
      <Icon name="book" size={38}/><h3>这里还没有手记</h3>
      <p className="hint">入座后，点一句话旁的书签，就能把它留下。</p>
    </div>}
  </Dialog>;
}
