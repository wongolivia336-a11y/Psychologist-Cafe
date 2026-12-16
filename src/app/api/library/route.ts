import { readings } from "@/lib/ai/reading";
import { retrieve } from "@/lib/rag/retrieve";

// No vector provider or chat request when looking up a passage.
export async function POST(request: Request) {
  const data: unknown = await request.json().catch(() => null);
  const query = data && typeof data === "object" && "query" in data ? data.query : null;
  if (typeof query !== "string" || !query.trim() || query.length > 160)
    return Response.json({ error: "请输入检索词。" }, { status: 400 });
  const results = await retrieve(query.trim(), { originalOnly: true, lexicalOnly: true, topK: 24 });
  const distinct = results.filter((hit, i) => results.findIndex(other =>
    other.meta.sourceId === hit.meta.sourceId && other.section === hit.section) === i);
  return Response.json(readings(distinct.slice(0, 6), []), { headers: { "Cache-Control": "private, no-store" } });
}
