import { useLanguage } from "./Language";
import type { Source } from "@/lib/ai/contract";
import { Icon } from "./Icon";
import Dialog from "./Dialog";

export function Passage({ source }: { source: Source }) {
  const { t } = useLanguage();
  const summary = source.license === "original-summary";
  const guide = source.license === "reading-guide";
  return <article className="reading">
    <small>{source.author} · {guide ? t("章节导读", "Reading guide") : summary ? t("概念札记", "Reading note") : t("原著选段", "Original passage")}</small>
    <h3>{source.section}</h3>
    {source.quote && <blockquote lang="en">“{source.quote}”</blockquote>}
    <p lang={source.lang || (summary ? "zh-CN" : "de")}>{source.excerpt}{source.excerpt.length === 480 && "…"}</p>
    <small>{source.title}{guide && source.year && " · " + source.year}{source.translator && t(" · 英译 ", " · trans. ") + source.translator}</small>
    {source.sourcePage?.startsWith("https://") && <a href={source.sourcePage} className="small-link" target="_blank" rel="noreferrer">
      {guide ? t("查阅版本", "View edition") : summary ? t("阅读相关词条", "Further reading") : t("查阅扫描本", "Open scan")}<Icon name="next" size={14}/>
    </a>}
  </article>;
}

export function Reading({ sources, onClose }: { sources: Source[]; onClose: () => void }) {
  const { t } = useLanguage();
  return <Dialog sheet title={t("参考资料", "Sources")} onClose={onClose}>
    {[true, false].map(used => sources.some(s => s.used === used) && <section key={String(used)}>
      <h3 className="section-label">{used ? t("本次引用", "Cited here") : t("延伸阅读", "Further reading")}</h3>
      {sources.filter(s => s.used === used).map(source => <Passage key={source.id} source={source}/>)}
    </section>)}
  </Dialog>;
}
