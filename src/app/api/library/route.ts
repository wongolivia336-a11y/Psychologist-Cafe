import { workSearch, readings } from "@/lib/ai/reading";
import { mentionedAuthors, rankConcepts } from "@/lib/library";
import { getCatalogue } from "@/lib/rag/catalogue";
import { guide } from "@/lib/works";
import { retrieve } from "@/lib/rag/retrieve";

// No vector provider or chat request when looking up a passage.
export async function POST(request: Request) {
  const data: unknown = await request.json().catch(() => null);
  const query = data && typeof data === "object" && "query" in data ? data.query : null;
  if (typeof query !== "string" || !query.trim() || query.length > 160)
    return Response.json({ error: "请输入检索词。" }, { status: 400 });
  const en = (data as { language?: string }).language === "en";
  const authors = mentionedAuthors(query);
  const ranked = rankConcepts((await getCatalogue()).cards, query);
  const linked = ranked.flatMap(card => {
    const hit = guide(card.section, en);
    return hit && (!authors.length || authors.some(id => id === hit.philosopher)) ? [hit] : [];
  });
  const guides = workSearch(query, en);
  // A Chinese author name has no literal match in the OCR. Give either author
  // button the same entry point, without broadening a specific search.
  const search = /^(?:胡塞尔|(?:edmund )?husserl)$/i.test(query.trim()) ? "Husserl" : query.trim();
  const german = authors.length && !authors.includes("husserl") ? []
    : await retrieve(search, { originalOnly: true, lexicalOnly: true, topK: 24 });
  const results = [...guides.filter(g => g.score > 1), ...linked, ...guides, ...german];
  const distinct = results.filter((hit, i) => results.findIndex(other =>
    other.meta.sourceId === hit.meta.sourceId && other.section === hit.section) === i);
  return Response.json(readings(distinct.slice(0, 6), []), { headers: { "Cache-Control": "private, no-store" } });
}
