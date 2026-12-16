"use client";

import { useLanguage } from "./Language";
import { displayName } from "@/lib/locale";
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
export function Notebook({ onClose, draft, onPick }: { onClose: () => void; draft?: Editor; onPick?: (note: Note) => void }) {
  const { t, en } = useLanguage();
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
      setError(t("此浏览器暂时无法写入手记。", "Notes can’t be saved in this browser."));
      return false;
    }
  }

  function save() {
    if (!editing) return;
    const text = editing.text.trim();
    if (!text) return;
    if (detectCrisis(text).level === "hard") return setError(t("这段话留在本次对话里。", "This stays in the current chat."));
    if (!editing.id && notes.length >= NOTE_LIMIT) return setError(t("手记已满，可以先删掉不再需要的内容。", "Your notebook is full. Delete a note to make room."));
    const entry = { ...editing, text, id: editing.id ?? crypto.randomUUID(), savedAt: Date.now() };
    if (change({ notes: [entry, ...notes.filter(n => n.id !== editing.id)] })) {
      if (draft) onClose();
      else edit(undefined);
    }
  }

  return <Dialog sheet title={editing ? t("写入手记", "Save to notes") : t("我的手记", "My notes")} onClose={onClose}>
    <p className="hint">{t("输入「记住，……」即可存入此浏览器。发送前可移除本轮带上的手记。", "Type “Remember, …” to save a note here. You can remove suggested notes before sending.")}</p>
    <label className="switch-row">{t("回忆相关手记", "Recall relevant notes")}
      <input type="checkbox" checked={recall} disabled={!available} onChange={() => change({ recall: !recall })} />
    </label>
    {(!available || error) && <p role="alert">{error || t("此浏览器暂时无法读取手记。", "Notes can’t be read in this browser.")}</p>}
    {editing ? <div className="editor">
      <h3>{displayName(guestById(editing.guest)!, en, true)}</h3>
      <textarea rows={6} aria-label={t("手记内容", "Note")} maxLength={NOTE_LENGTH} value={editing.text}
        onChange={e => edit({ ...editing, text: e.target.value })} />
      <div className="actions">
        <button className="secondary" onClick={() => draft ? onClose() : edit(undefined)}>{t("取消", "Cancel")}</button>
        <button className="primary" disabled={!available || !editing.text.trim()} onClick={save}>{t("保存手记", "Save")}</button>
      </div>
    </div> : notes.length ? notes.map(note => <article className="note" key={note.id}>
      <div className="row"><strong>{displayName(guestById(note.guest)!, en, true)}</strong>
        <small>{new Date(note.savedAt).toLocaleDateString(en ? "en" : "zh-CN")}</small></div>
      <p>{note.text}</p>
      <div className="actions">
        {deleting === note.id ? <>
          <button onClick={() => remove("")}>{t("取消", "Cancel")}</button>
          <button className="danger" onClick={() => change({ notes: notes.filter(n => n.id !== note.id) })}>{t("确认删除", "Delete")}</button>
        </> : <>
          {onPick && <button className="small-link" onClick={() => { onClose(); onPick(note); }}>{t("接着聊", "Continue")} <Icon name="arrow" size={15}/></button>}
          <button aria-label={t("编辑手记", "Edit note")} className="icon" onClick={() => edit(note)}><Icon name="pen"/></button>
          <button aria-label={t("删除手记", "Delete note")} className="icon" onClick={() => remove(note.id)}><Icon name="trash"/></button>
        </>}
      </div>
    </article>) : <div className="empty">
      <Icon name="book" size={38}/><h3>{t("这里还没有手记", "No notes yet")}</h3>
      <p className="hint">{t("点对话旁的书签，把想留下的句子存到这里。", "Bookmark a line from the conversation to keep it here.")}</p>
    </div>}
  </Dialog>;
}
