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
          body: JSON.stringify({ query: term }),
        });
        if (!res.ok) throw new Error();
        const data = await res.json();
        if (!signal.aborted) set(data);
      } catch { if (!signal.aborted) error(true); }
    }, 240);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [term]);

  if (!term) return <p className="hint">检索胡塞尔《逻辑研究》两卷德文原著。可以用中文概念或德文词语。</p>;
  if (failed) return <p role="alert">原著检索失败，请重新输入。</p>;
  if (!matches) return <p role="status" className="hint">查找中…</p>;
  return matches.length ? matches.map(source => <Passage key={source.id} source={source}/>)
    : <p className="hint">没有找到相关原文，换个关键词试试。</p>;
}

export default function Library({ cards, originalCount, onChoose, onClose }: Props) {
  const [original, showOriginal] = useState(false);
  const [query, search] = useState("");
  const [author, select] = useState("all");
  const term = query.trim().toLowerCase();
  const pool = cards.filter(c => author === "all" || c.philosopher === author);
  const matched = pool.filter(card => {
    const view = guestById(card.philosopher);
    return [card.section, view?.name, view?.latin, view?.field, card.question, card.text, ...card.tags]
      .some(value => value?.toLowerCase().includes(term));
  });
  const entries = matched.length ? matched : rankConcepts(pool, term);

  return <Dialog sheet title="知识库" onClose={onClose}>
    <div className="library-tabs">
      <button aria-pressed={!original} onClick={() => showOriginal(false)}>概念 <small>{cards.length}</small></button>
      <button aria-pressed={original} onClick={() => showOriginal(true)}>原著 <small>{originalCount.toLocaleString("zh-CN")}</small></button>
    </div>
    <label className="search">
      <Icon name="search"/>
      <input type="search" value={query} onChange={e => search(e.target.value)} maxLength={160}
        aria-label="搜索知识库" placeholder={original ? "查原文，如 意向 / Intention" : "搜概念、作者或关键词…"} />
    </label>
    {original ? <>
      {!term && <div className="authors">
        {["意向", "表达", "明见", "真理", "心理主义"].map(word =>
          <button key={word} onClick={() => search(word)}>{word}</button>)}
      </div>}
      <Originals key={term} term={term}/>
    </> : <>
      <div className="authors">
        <button aria-pressed={author === "all"} onClick={() => select("all")}>全部</button>
        {guests.map(g => <button key={g.id} aria-pressed={author === g.id} onClick={() => select(g.id)}>{g.short}</button>)}
      </div>
      {entries.length === 0 && <p className="hint">没有找到相关概念。<button className="small-link" onClick={() => showOriginal(true)}>查原著</button></p>}
      {entries.map(card => <details key={card.id} className="entry" name="concept">
        <summary>
          <strong>{card.section}</strong><span>{guestById(card.philosopher)?.short}</span><Icon name="down" size={15}/>
        </summary>
        {card.text.split(/\n\s*\n/).map(part => <p key={part}>{part}</p>)}
        <div className="row">
          {card.sourcePage?.startsWith("https://") && <a className="quiet" href={card.sourcePage} target="_blank" rel="noreferrer">相关文献 <Icon name="next" size={14}/></a>}
          <button className="from-entry" onClick={() => onChoose(card)}>用这个概念提问 <Icon name="arrow" size={16}/></button>
        </div>
      </details>)}
    </>}
  </Dialog>;
}
