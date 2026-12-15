import { Suspense } from "react";
import { notFound } from "next/navigation";
import MealScene from "@/components/MealScene";
import AdultGate from "@/components/AdultGate";
import { guests, guestById } from "@/lib/guests";

export function generateStaticParams() {
  return guests.map(({ id }) => ({ id }));
}

export default async function TablePage({ params }: { params: Promise<{ id: string }> }) {
  const guest = guestById((await params).id);
  if (!guest) notFound();
  return <AdultGate guest={guest}>
    <Suspense fallback={<div aria-busy="true" />}>
      <MealScene key={guest.id} guest={guest}/>
    </Suspense>
  </AdultGate>;
}
