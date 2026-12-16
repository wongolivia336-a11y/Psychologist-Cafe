import type { Guest, GuestId } from "./guests";
export type Language = "zh" | "en";
export const prompts: Record<GuestId, [string, string]> = {
  beauvoir: ["If you owed no explanation,", "what would you choose?"],
  husserl: ["Just now,", "what caught your attention?"],
  lacan: ["When did you last", "lose track of time?"],
  "merleau-ponty": ["Which way does your body", "know by heart?"],
  zizek: ["Who said a day off", "had to be productive?"],
  all: ["What’s on your mind", "right now?"],
};
export function displayName(guest: Guest, en: boolean, full = false) {
  if (!en) return full ? guest.name : guest.short;
  if (guest.id === "all") return full ? "All voices" : "Café";
  return full ? guest.latin : guest.latin.split(" ").at(-1)!;
}
