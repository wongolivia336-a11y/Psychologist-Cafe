import type { GuestId } from "../guests";
import { recallNotes } from "../notes";
import type { ChatMessage, TurnInput } from "./contract";
import { asksToRemember, detailQuestion, factsOnly, isCorrection, refersToFacts } from "./intent";
import { isFollowUp, sceneTurns } from "./perspective";

// An answer or a leading question is never evidence. Keep the declarative
// part of a mixed turn verbatim, including its negation and punctuation.
export function statements(text: string) {
  return text.trim().split(/(?<=[。！？!?；;\n])|(?<=\.)\s+|[，,]\s*(?=你说|你觉得|你怎么看|请只|到底|为什么|怎么会|该不该|what |why |how )/i).filter(part => {
    const s = part.trim();
    return s && !/[?？]$/.test(s) && !factsOnly(s) && !isFollowUp(s) && !asksToRemember(s)
      && !/^(?:请|假如|假设|如果|为什么|你觉得|what |why |if |suppose |please )|(?:吗|呢)[。！]?$/i.test(s);
  }).join(" ").trim();
}

const color = /(?:[浅深淡暗亮墨米粉天藏橙酒草湖鹅]?[红橙黄绿青蓝紫棕灰白黑粉金银褐咖]色|[红橙黄绿青蓝紫棕灰白黑粉]的|\b(?:red|blue|green|yellow|white|black|pink|purple|violet|orange|brown|gr[ae]y)\b)/gi;
const place = /(?:在|进|于|到)([^，。？！,;；\n]{1,20}?(?:里面|底下|上面|下面|中间|后面|里|中|上|下|旁|边|内|外))(?=$|[，。？！,;；\s了])/;
const wantsColor = /颜色|什么色|啥色|colou?r/i;
const wantsPlace = /在哪|哪儿|哪里|何处|位置|什么地方|哪个地方|\bwhere\b/i;

function answerDetails(q: string, lines: string[], en: boolean) {
  const parts: string[] = [];
  let uncertain = false;
  function unique(values: string[], missing: string) {
    const distinct = [...new Set(values)];
    if (distinct.length > 1) uncertain = true;
    parts.push(distinct[0] ?? missing);
  }
  if (wantsColor.test(q)) {
    const values = lines.map(t => {
      const positive = t.replace(/不是[^，,。]+[，,]/g, "").replace(place, "");
      if (/(?:不是|并非|不确定|没说|not |wasn't )[^，。]*?(?:色|blue|green|red)/i.test(positive)) return [];
      return positive.match(color);
    }).find(v => v !== null);
    unique(values ?? [], en ? "you didn’t mention a color" : "你没提到颜色");
  }
  if (wantsPlace.test(q) && !en) {
    const locations = lines.map(t => Array.from(t.replace(/(?:没|不)在[^，。！]+/g, "").matchAll(new RegExp(place, "g")), m => m[1])).find(v => v.length);
    if (locations) unique(locations, "");
    else if (lines.some(t => /(?:在|进|于|到)/.test(t))) return;
    else parts.push("你没提到位置");
  }
  if (uncertain) return en ? "Which one did you mean?" : "这里提到了不止一个，你指的是哪一个？";
  if (parts.length && !/多久|几[年天月]|叫什么|什么时候|how long|when\b/i.test(q) && !(en && wantsPlace.test(q))) {
    return parts.join(en ? ", " : "，") + (en ? "." : "。");
  }
}

// Search previous user statements using the same bilingual matching as
// the notebook. Keep links to their actual turns so a correction can
// travel with an older memory, even when it omits the subject.
export function relatedTurns(guest: GuestId, prior: ChatMessage[], current: string) {
  const records = prior.flatMap((m, i) => {
    if (m.role !== "user" || isFollowUp(m.content) || (!isCorrection(m.content) && refersToFacts(m.content))) return [];
    const text = statements(m.content);
    return text ? [{id: String(i), guest, text, savedAt: i}] : [];
  });
  const best = recallNotes(records, guest, current)[0];
  if (!best) return [];
  const start = records.indexOf(best);
  let first = start;
  // A terse correction may itself be the highest scoring record.
  while (first > 0 && isCorrection(records[first].text)) first--;
  let end = start + 1;
  while (end < records.length && isCorrection(records[end].text)) end++;
  return records.slice(first, end).map(entry => prior[entry.savedAt]);
}

export function recallFacts(guest: GuestId, input: TurnInput, messages: ChatMessage[]) {
  const current = messages.at(-1)!.content;
  const en = input.language === "en";
  const prior = messages.slice(0, -1);
  const scene = sceneTurns(prior);
  const correction = prior.length > 0 && isCorrection(current);
  if (!refersToFacts(current) && !(scene.length && detailQuestion(current) && current.length < 80)) return;
  if (/why\b|explain|analyse|analyze|分析|为什么|怎么看|解释|有什么关系|怎么理解|帮我想|怎么想|你觉得|怎么做|如何|你会|what do you think|how (?:do|would|should)/i.test(current)) return;

  const notebook = /手记|notebook|my notes/i.test(current);
  const missing = en ? "I couldn’t find that in our conversation or your selected notes." : "我没找到这段记录。";
  const quote = (lines: string[], saved: boolean) => {
    if (!lines.length) return missing;
    if (en) return (saved ? "From your notes" : "You said") + " — " + lines.map(l => "“" + l + "”").join("\n\n");
    return (saved ? "手记里写着" : "刚才你说过") + lines.map(l => "「" + l + "」").join("\n\n");
  };
  if (notebook) return quote(input.notes, true);
  const related = relatedTurns(guest, prior, current);
  const account = scene.map(m => statements(m.content)).filter(Boolean);
  const deictic = factsOnly(current) || /它|刚才|刚刚|那张|那个|那件|^什么颜色|^颜色呢|^位置呢|^在哪|^夹在|\bit\b/i.test(current);
  if (correction && factsOnly(current)) {
    const fresh = statements(current).split(/(?<=[。！.])\s*/).filter(line => !isCorrection(line));
    // A positive restatement may be shorter than the original. If the
    // location is unchanged, prefer the user's complete action over a fragment.
    const first = account[0];
    const location = fresh[0]?.match(place)?.[1];
    if (first && account.length === 1 && location && first.includes(location) && !fresh[0].match(color) &&
        /还|依然|仍然/.test(fresh[0])) return quote([first], false);
    if (fresh.length) return quote(fresh, false);
    return quote([statements(current)].filter(Boolean), false);
  }
  // Newest amendments win. Older statements fill only details the amendment omits.
  const lines = related.length ? related.map(m => statements(m.content)).reverse()
    : deictic ? account.reverse() : [];
  if (!lines.length) return quote(input.notes, true);
  if (detailQuestion(current) && (wantsColor.test(current) || wantsPlace.test(current))) {
    const answer = answerDetails(current, lines, en);
    if (answer) return answer;
  }
  return quote([lines[0]], false);
}
