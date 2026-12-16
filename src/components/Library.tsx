import { guide, workTopics } from "@/lib/works";
import { useLanguage } from "./Language";
import { displayName } from "@/lib/locale";
import { englishNotes } from "@/lib/english-notes";
import { useEffect, useState } from "react";
import type { Source } from "@/lib/ai/contract";
import { type Concept, rankConcepts } from "@/lib/library";
import { guestById, guests } from "@/lib/guests";
import Dialog from "./Dialog";
import { Passage } from "./Reading";
import { Icon } from "./Icon";

type Props = {
  cards: Concept[];
  originalCount: number;
  onChoose: (card: Concept) => void;
  onClose: () => void;
};

function Originals({ term }: { term: string }) {
  const { t, lang } = useLanguage();
  const [matches, set] = useState<Source[]>();
  const [failed, error] = useState(false);
  useEffect(() => {
    if (!term) return;
    const controller = new AbortController();
    const { signal } = controller;
    const timer = setTimeout(async () => {
      try {
        const res = await fetch("/api/library", {
          method: "POST", signal, headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ query: term, language: lang }),
        });
        if (!res.ok) throw new Error();
        const data = await res.json();
        if (!signal.aborted) set(data);
      } catch { if (!signal.aborted) error(true); }
    }, 240);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [term, lang]);

  if (!term) return <p className="hint">{t("按作者、书名或概念查找章节导读与胡塞尔《逻辑研究》德文原文。", "Find chapter guides and passages from Husserl’s Logical Investigations in German.")}</p>;
  if (failed) return <p role="alert">{t("原著检索失败，请重新输入。", "Search failed. Please try again.")}</p>;
  if (!matches) return <p role="status" className="hint">{t("查找中…", "Looking…")}</p>;
  return matches.length ? matches.map(source => <Passage key={source.id} source={source}/>)
    : <p className="hint">{t("没有找到相关原文，换个关键词试试。", "No matches. Try a different word.")}</p>;
}

export default function Library({ cards, originalCount, onChoose, onClose }: Props) {
  const { t, en } = useLanguage();
  const [original, showOriginal] = useState(false);
  const [query, search] = useState("");
  const [author, select] = useState("all");
  const term = query.trim().toLowerCase();
  const pool = cards.filter(c => author === "all" || c.philosopher === author);
  const matched = pool.filter(card => {
    const view = guestById(card.philosopher);
    const entry = englishNotes[card.section];
    return [entry?.title, entry?.question, entry?.text, ...(entry?.tags ?? []), card.section, view?.name, view?.latin, view?.field, card.question, card.text, ...card.tags]
      .some(value => value?.toLowerCase().includes(term));
  });
  const entries = (matched.length ? matched : rankConcepts(pool, term)).map(card => {
    const work = guide(card.section, en);
    const translated = en && englishNotes[card.section];
    return { ...card, ...(translated || {}), section: translated ? translated.title : card.section, work };
  });

  return <Dialog sheet title={t("知识库", "Library")} onClose={onClose}>
    <div className="library-tabs">
      <button aria-pressed={!original} onClick={() => showOriginal(false)}>{t("概念", "Concepts")} <small>{cards.length}</small></button>
      <button aria-pressed={original} onClick={() => showOriginal(true)}>{t("原著", "Works")} <small>{(originalCount + workTopics.length).toLocaleString(en ? "en" : "zh-CN")}</small></button>
    </div>
    <label className="search">
      <Icon name="search"/>
      <input type="search" value={query} onChange={e => search(e.target.value)} maxLength={160}
        aria-label={t("搜索知识库", "Search the library")} placeholder={original ? t("搜作者、作品或概念…", "Search by author, book or idea…") : t("搜概念、作者或关键词…", "Search concepts, authors, keywords…")} />
    </label>
    {original ? <>
      {!term && <div className="authors">
        {guests.map(g => displayName(g, en)).map(word =>
          <button key={word} onClick={() => search(word)}>{word}</button>)}
      </div>}
      <Originals key={term + String(en)} term={term}/>
    </> : <>
      <div className="authors">
        <button aria-pressed={author === "all"} onClick={() => select("all")}>{t("全部", "All")}</button>
        {guests.map(g => <button key={g.id} aria-pressed={author === g.id} onClick={() => select(g.id)}>{displayName(g, en)}</button>)}
      </div>
      {entries.length === 0 && <p className="hint">{t("没有找到相关概念。", "No matching concepts. ")}<button className="small-link" onClick={() => showOriginal(true)}>{t("查原著", "Search works")}</button></p>}
      {entries.map(card => <details key={card.id} className="entry" name="concept">
        <summary>
          <strong>{card.section}</strong><span>{displayName(guestById(card.philosopher)!, en)}</span><Icon name="down" size={15}/>
        </summary>
        {card.text.split(/\n\s*\n/).map(part => <p key={part}>{part}</p>)}
        {card.work && <Passage source={{ id: card.work.id, section: card.work.section, ...card.work.meta, excerpt: card.work.text, used: false }}/>}
        <div className="row">
          {card.sourcePage?.startsWith("https://") && <a className="quiet" href={card.sourcePage} target="_blank" rel="noreferrer">{t("相关文献", "Further reading")} <Icon name="next" size={14}/></a>}
          <button className="from-entry" onClick={() => onChoose(card)}>{t("用这个概念提问", "Ask about this")} <Icon name="arrow" size={16}/></button>
        </div>
      </details>)}
    </>}
  </Dialog>;
}
