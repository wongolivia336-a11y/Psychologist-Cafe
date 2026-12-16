import Desk from "./Desk";
import { LanguageProvider } from "./Language";
import { library, type Guest } from "@/lib/guests";
import { getCatalogue } from "@/lib/rag/catalogue";
import type { Language } from "@/lib/locale";

export async function Cafe({ language, guest = library }: { language: Language; guest?: Guest }) {
  return <LanguageProvider initial={language}>
    <Desk key={guest.id} initialView={guest} {...await getCatalogue()}/>
  </LanguageProvider>;
}
