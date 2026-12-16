import { topics, recurringTheme } from "./topics";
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

const overlap = (left: Set<string>, right: Set<string>) => [...left].filter(t => right.has(t));

// Exact words are strongest when they distinguish one note from the rest. Topic overlap
// bridges paraphrases but a generic date, job or person alone shouldn't disclose a note.
const generic = new Set(["work", "holiday", "duration", "social", "loss", "motion", "sound", "voice", "ritual"]);
const index = new WeakMap<Note, { words: Set<string>; themes: Set<string> }>();
function features(note: Note) {
  if (!index.has(note)) index.set(note, { words: terms(note.text), themes: topics(note.text) });
  return index.get(note)!;
}

export function recallNotes(notes: Note[], guest: GuestId, text: string) {
  const query = terms(text);
  if (!text.trim() || /(?:别|不要|不必|不用|别再)(?:再)?(?:提|记|回忆|翻|使用|带上)|忘了上次|不聊之前/.test(text)) return [];
  const themes = topics(text);
  const scoped = notes.filter(n => n.guest === guest);
  const frequency = new Map<string, number>();
  for (const note of scoped) for (const word of features(note).words) {
    frequency.set(word, (frequency.get(word) ?? 0) + 1);
  }
  const ranked = scoped.map(note => {
    const { words, themes: remembered } = features(note);
    const shared = overlap(themes, remembered);
    const exact = overlap(query, words).reduce((sum, t) =>
      sum + 1 + Math.log((1 + scoped.length) / (1 + frequency.get(t)!)), 0);
    const semantic = shared.reduce((sum, t) => sum + (generic.has(t) ? 0.45 : 1.2), 0);
    const supported = shared.length >= 2 || exact > 0
      || shared.some(t => !generic.has(t) && recurringTheme(note.text, t));
    return { note, score: exact + (supported ? semantic : 0) };
  }).sort((a, b) => b.score - a.score || b.note.savedAt - a.note.savedAt);
  const broad = /^(?:你)?(?:还记得吗|我的手记|(?:还记得)?(?:上次|之前|那天)(?:我|我们)?(?:说|聊)(?:的|了|过)?(?:话|什么|什么内容)?吗?)[呢啊？?。\s]*$/.test(text.trim());
  const seen = new Set<string>();
  const output: Note[] = [];
  for (const { note, score } of ranked) {
    const key = note.text.trim().replace(/\s+/g, "");
    if ((!broad && score < 1) || seen.has(key)) continue;
    seen.add(key);
    output.push(note);
    if (output.length === 2) break;
  }
  return output;
}

// An explicit imperative saves the user's words locally. Questions, quotes and casual
// mentions of remembering do not cause writes. Preserve the existing notebook controls.
export function rememberRequest(text: string) {
  const match = text.trim().match(/^(?:请|麻烦你)?(?:帮我)?(?:记住|记下|写进手记|存入手记)[，,:：\s]+([\s\S]+)$/);
  return match?.[1]?.trim() || undefined;
}

export function remember(guest: GuestId, text: string) {
  const { available, notes } = loadNotebook();
  if (!available) throw new Error("此浏览器暂时无法写入手记。");
  if (text.length > NOTE_LENGTH) throw new Error("手记太长了，可以分成两条保存。");
  const existing = notes.find(n => n.text === text && n.guest === guest);
  if (!existing && notes.length >= NOTE_LIMIT) throw new Error("手记已满，可以先删掉一条。");
  const entry = { id: existing?.id ?? crypto.randomUUID(), guest, text, savedAt: Date.now() };
  updateNotebook({ notes: [entry, ...notes.filter(n => n.id !== entry.id)] });
}
