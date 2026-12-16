import type { GuestId } from "../guests";

export const voices = {
  linen: { name: "亚麻", model: "vits", sid: 180, speed: 0.92 },
  sage:  { name: "鼠尾草", model: "vits", sid: 57, speed: 0.94 },
  cedar: { name: "雪松", model: "vits", sid: 23, speed: 0.89 },
  brass: { name: "黄铜", model: "vits", sid: 83, speed: 0.92 },
  tea:   { name: "焙茶", model: "vits", sid: 15, speed: 0.9 },
  iris:  { name: "鸢尾", model: "kokoro", sid: 17, speed: 1.04 },
  ink:   { name: "墨水", model: "kokoro", sid: 71, speed: 1.04 },
  maple: { name: "Maple", model: "kokoro", sid: 0, speed: 0.95 },
  sol:   { name: "Sol", model: "kokoro", sid: 1, speed: 0.95 },
  vale:  { name: "Vale", model: "kokoro", sid: 2, speed: 0.95 },
} as const;

export type Voice = keyof typeof voices;
export const voiceIds = Object.keys(voices) as Voice[];
export const greeting = "我在听，慢慢说。";
const seats: Record<GuestId, Voice> = {
  beauvoir: "linen", husserl: "tea", lacan: "cedar", "merleau-ponty": "ink", zizek: "brass", all: "sage",
};

const english = new Set<Voice>(["maple", "sol", "vale"]);
export const availableVoices = (en: boolean) => voiceIds.filter(id => english.has(id) === en);
export const greetingFor = (id: Voice) => english.has(id) ? "Hello, take your time." : greeting;
const key = (seat: GuestId, en: boolean) => "cafe:voice:" + (en ? "en:" : "") + seat;

export function preferredVoice(seat: GuestId, en = false): Voice {
  try {
    const saved = localStorage.getItem(key(seat, en));
    if (saved && availableVoices(en).includes(saved as Voice)) return saved as Voice;
  } catch { /* Private browsing. */ }
  if (!en) return seats[seat];
  return seat === "beauvoir" || seat === "all" ? "maple" : seat === "lacan" || seat === "zizek" ? "sol" : "vale";
}

export function rememberVoice(seat: GuestId, voice: Voice) {
  try { localStorage.setItem(key(seat, english.has(voice)), voice); } catch { /* Use it for this call. */ }
}
