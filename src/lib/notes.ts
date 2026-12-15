import { guestById, type GuestId } from "./guests";
import { tokenize } from "./rag/tokenize";

export type Note = {
  id: string;
  guest: GuestId;
  text: string;
  savedAt: number;
};

export const NOTE_LIMIT = 60;
export const NOTE_LENGTH = 480;
const STORAGE = "cafe:notes:v1";
const CHANGE = "cafe:notes-changed";
const DISABLED = "cafe:recall-off";

export function loadNotebook() {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(STORAGE) ?? "[]");
    if (!Array.isArray(raw)) throw new Error();
    const notes: Note[] = raw.filter(note => note && typeof note.id === "string"
      && guestById(note.guest) && typeof note.text === "string"
      && note.text.length <= NOTE_LENGTH && Number.isFinite(note.savedAt));
    return { notes, recall: localStorage.getItem(DISABLED) !== "1", available: true };
  } catch {
    return { notes: [], recall: false, available: false };
  }
}

export function updateNotebook(change: { notes: Note[] } | { recall: boolean }) {
  if ("notes" in change) localStorage.setItem(STORAGE, JSON.stringify(change.notes));
  else localStorage.setItem(DISABLED, change.recall ? "0" : "1");
  window.dispatchEvent(new Event(CHANGE));
}

export function watchNotebook(refresh: () => void) {
  window.addEventListener("storage", refresh);
  window.addEventListener(CHANGE, refresh);
  return () => {
    window.removeEventListener("storage", refresh);
    window.removeEventListener(CHANGE, refresh);
  };
}

// Search before transmission. Ignore single characters and commonplace conversation fillers.
const filler = new Set(["今天", "昨天", "现在", "还是", "就是", "有点", "这个", "那个", "觉得", "我们", "记得", "喜欢", "以前", "我想", "想起", "我的", "你的", "我在"]);
function terms(text: string) {
  return new Set(tokenize(text).filter(t => t.length > 1 && !filler.has(t) && !/^[我你他她的了在是有]|[的了是]$/.test(t)));
}

export function recallNotes(notes: Note[], guest: GuestId, text: string) {
  const query = terms(text);
  const explicit = /还记得|上次|那天说|之前说|我的手记/.test(text);
  const ranked = notes
    .filter(note => note.guest === guest)
    .map(note => ({ note, hits: [...terms(note.text)].filter(t => query.has(t)).length }))
    .sort((a, b) => b.hits - a.hits || b.note.savedAt - a.note.savedAt);
  const matches = ranked.filter(({ hits }) => hits > 0);
  return (matches.length || !explicit ? matches : ranked).slice(0, 2).map(({ note }) => note);
}
