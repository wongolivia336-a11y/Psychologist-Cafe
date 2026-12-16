import type { GuestId } from "../guests";

export const voices = {
  linen: { name: "亚麻", model: "vits", sid: 180, speed: 0.92 },
  sage:  { name: "鼠尾草", model: "vits", sid: 57, speed: 0.94 },
  cedar: { name: "雪松", model: "vits", sid: 23, speed: 0.89 },
  brass: { name: "黄铜", model: "vits", sid: 83, speed: 0.92 },
  tea:   { name: "焙茶", model: "vits", sid: 15, speed: 0.9 },
  iris:  { name: "鸢尾", model: "kokoro", sid: 17, speed: 1.04 },
  ink:   { name: "墨水", model: "kokoro", sid: 71, speed: 1.04 },
} as const;

export type Voice = keyof typeof voices;
export const voiceIds = Object.keys(voices) as Voice[];
export const greeting = "我在听，慢慢说。";
const seats: Record<GuestId, Voice> = {
  beauvoir: "linen", husserl: "tea", lacan: "cedar", "merleau-ponty": "ink", zizek: "brass", all: "sage",
};

export function preferredVoice(seat: GuestId) {
  try {
    const saved = localStorage.getItem("cafe:voice:" + seat);
    if (saved && Object.hasOwn(voices, saved)) return saved as Voice;
  } catch { /* Private browsing. */ }
  return seats[seat];
}

export function rememberVoice(seat: GuestId, voice: Voice) {
  try { localStorage.setItem("cafe:voice:" + seat, voice); } catch { /* Use it for this call. */ }
}
