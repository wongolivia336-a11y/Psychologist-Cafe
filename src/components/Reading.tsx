import type { Source } from "@/lib/ai/contract";
import type { Guest } from "@/lib/guests";
import { Icon } from "./Icon";
import Dialog from "./Dialog";

export function Reading({ guest, sources, onClose }: { guest: Guest; sources: Source[]; onClose: () => void }) {
  return <Dialog sheet title="桌边书页" onClose={onClose}>
    <h3>{guest.book}</h3>
    <p className="hint">{guest.name} · {guest.grounding}</p>
    {sources.length === 0 && <p className="hint reading">聊到相关内容时，可以在每句话下方查看书页。</p>}
    {[...sources].sort((a,b) => Number(b.used) - Number(a.used)).map(source => <article key={source.id} className="reading">
      <div className="row"><small>{source.license === "original-summary" ? "概念札记" : "原著选段"}</small>
        <small className={source.used ? "accent" : ""}>{source.used ? "本轮参考" : "延伸阅读"}</small></div>
      <h3>{source.section}</h3>
      <p lang={source.license === "original-summary" ? "zh-CN" : "de"}>{source.excerpt}{source.excerpt.length === 480 && "…"}</p>
      <small>{source.title}</small>
      {source.sourcePage && <a href={source.sourcePage} className="small-link" target="_blank" rel="noreferrer">
        {source.license === "original-summary" ? "阅读相关词条" : "查阅扫描本"}<Icon name="next" size={14}/>
      </a>}
    </article>)}
  </Dialog>;
}
