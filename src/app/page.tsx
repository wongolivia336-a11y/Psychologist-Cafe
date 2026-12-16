import Desk from "@/components/Desk";
import { library } from "@/lib/guests";
import { getCatalogue } from "@/lib/rag/catalogue";

export default async function Home() {
  return <Desk initialView={library} {...await getCatalogue()}/>;
}
