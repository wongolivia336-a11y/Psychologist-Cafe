import type { Source } from "@/lib/ai/contract";
import { Icon } from "./Icon";
import Dialog from "./Dialog";

export function Passage({ source }: { source: Source }) {
  const summary = source.license === "original-summary";
  return <article className="reading">
    <small>{source.author} · {summary ? "概念札记" : "原著选段"}</small>
    <h3>{source.section}</h3>
    <p lang={summary ? "zh-CN" : "de"}>{source.excerpt}{source.excerpt.length === 480 && "…"}</p>
    <small>{source.title}</small>
    {source.sourcePage?.startsWith("https://") && <a href={source.sourcePage} className="small-link" target="_blank" rel="noreferrer">
      {summary ? "阅读相关词条" : "查阅扫描本"}<Icon name="next" size={14}/>
    </a>}
  </article>;
}

export function Reading({ sources, onClose }: { sources: Source[]; onClose: () => void }) {
  return <Dialog sheet title="参考资料" onClose={onClose}>
    {[true, false].map(used => sources.some(s => s.used === used) && <section key={String(used)}>
      <h3 className="section-label">{used ? "本次引用" : "延伸阅读"}</h3>
      {sources.filter(s => s.used === used).map(source => <Passage key={source.id} source={source}/>)}
    </section>)}
  </Dialog>;
}
