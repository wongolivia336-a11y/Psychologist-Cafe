import { notFound } from "next/navigation";
import { Cafe } from "@/components/Cafe";
import { guests } from "@/lib/guests";

export function generateStaticParams() {
  return guests.map(({ id }) => ({ id }));
}

// Keep bookmarked links as optional presets for the same composer.
export default async function TablePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const guest = guests.find(view => view.id === id);
  if (!guest) notFound();
  return <Cafe language="zh" guest={guest}/>;
}
