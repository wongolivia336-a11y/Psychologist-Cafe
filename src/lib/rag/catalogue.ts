import { catalogue } from "../library";
import { loadIndex } from "./retrieve";

// Only publish the short editorial entries. Full texts and term statistics stay on the server.
export async function getCatalogue() {
  const { chunks } = await loadIndex();
  return {
    cards: catalogue(chunks),
    originalCount: chunks.filter(c => c.meta.license === "public-domain").length,
  };
}
