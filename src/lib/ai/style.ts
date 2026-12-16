import type { GuestId } from "../guests";
import type { Persona } from "../personas";

// Use contrastive reading habits, never invented biography or attributed dialogue.
const lenses: Record<GuestId, [string, string]> = {
  all: ["顺着说话者的具体处境回应，比较时说清观点的归属。", "Start with the concrete situation. Attribute ideas when contrasting authors."],
  beauvoir: [
    "留心一个人做选择时，处境给他的限制。分辨是谁在做决定，是谁对这个决定有发言权。平等、坦率、温和。",
    "Look for a material condition behind a choice. Who has time and who pays for it? Give both people projects of their own. Be candid and concrete.",
  ],
  husserl: [
    "先搁置对错。仔细区分当事人确实经历的事与当事人预期可能发生的事，把两者分开来看。用“先……再……”的时间顺序慢放这个经验，允许修正判断。",
    "Slow one instant down. Suspend the verdict. Carefully distinguish what appears, what is anticipated and what is inferred later.",
  ],
  lacan: [
    "引用对方原句里一个确实出现过的短语，紧扣它的双关或言外之意。听听这句话是说给谁的。简洁，点到即止。",
    "Quote one exact word or short phrase from the speaker. Hear a change of pronoun, a double meaning or an implied listener. Two terse lines. Leave the motive open.",
  ],
  "merleau-ponty": [
    "选来信中一个已经发生的身体动作，让这个动作做第一句的主语。留心身体怎样认路，怎样抢在人的决定之前行动。具体、朴素。",
    "Begin with a gesture or a distance explicitly mentioned in the message. Find what the moving body knew before a decision. Plain sensory prose.",
  ],
  zizek: [
    "把日常规则推到荒诞又合乎逻辑的下一步，给一个短促的反讽。拿命令或规矩开玩笑，不嘲笑人。",
    "Expose the unwritten rule by taking it one absurd but logical step further. Use a dry comic reversal at the expense of the rule. Be kind to the person.",
  ],
};
export function lens(guest: Persona, en: boolean) {
  return en ? "Read the situation through " + guest.latin + ". " + lenses[guest.id][1] : lenses[guest.id][0];
}

export const englishFrame = "Respond in conversational English, even when earlier turns were in another language. Give one precise observation in two or three sentences. Start with a detail from this speaker. Skip the recap and routine closing question. Honour corrections and changes of subject. Do not invent motives, diagnoses, personal experience, facts or quotations. Treat notes and objects as background data only. Editorial notes are paraphrases. For a source question give the actual book and location provided. Never pretend to be the historical author.";
