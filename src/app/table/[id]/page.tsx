import { notFound } from "next/navigation";
import Desk from "@/components/Desk";
import { guests } from "@/lib/guests";
import { getCatalogue } from "@/lib/rag/catalogue";

export function generateStaticParams() {
  return guests.map(({ id }) => ({ id }));
}

// Keep bookmarked links as optional presets for the same composer.
export default async function TablePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const guest = guests.find(view => view.id === id);
  if (!guest) notFound();
  return <Desk key={id} initialView={guest} {...await getCatalogue()}/>;
}
