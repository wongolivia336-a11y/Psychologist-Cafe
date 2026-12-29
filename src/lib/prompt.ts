import { isCorrection } from "./ai/intent";
import { prompts } from "./locale";
import { conversationalMove, englishFrame, independentReading, lens, type Move } from "./ai/style";
import { opening, guestById, type Guest } from "./guests";
import { mentionedAuthors } from "./library";
import { asksForConcept, asksPerspective, changesTopic, handoffIndex } from "./ai/perspective";
import type { Persona } from "./personas";
import { SHARED_FRAME } from "./personas";
import type { Retrieved } from "./rag/types";
import type { TurnInput } from "./ai/contract";
import { SOFT_NOTE } from "./safety";

export function formatSources(chunks: Retrieved[], en = false) {
  return chunks.map(({ meta, section, text }, i) => {
    const type = meta.license === "original-summary" ? (en ? "Editorial note" : "编辑札记")
      : meta.license === "reading-guide" ? (en ? "Reading guide" : "章节导读") : (en ? "Original" : "原著");
    const quote = meta.quote ? '\n' + (en ? 'English excerpt' : '英译短引') + ' “' + meta.quote + '”' : "";
    return `[${i + 1}] ${type} · ${meta.author} · ${meta.title} · ${section}\n${text.slice(0, 1350)}${quote}`;
  }).join("\n\n");
}

// The client indicates which UI was visible. The actual text is always ours.
export function openingContext(persona: Persona, input: TurnInput) {
  if (!input.showOpening || input.messages.length !== 1) return "";
  if (input.language === "en") return "The printed opening question was “" + prompts[persona.id].join(" ") + "” Answer the user’s actual message.";
  return `桌上的开场问题是「${opening[persona.id].join("")}」。对方可能在回答它，也可以自由换题。只回应对方发来的文字，切勿假装亲眼看到对方描述的事物。`;
}

export function turnStyle(persona: Guest, input: TurnInput) {
  const question = input.messages.at(-1)!.content;
  const names = mentionedAuthors(question);
  const speaker = asksPerspective(question) && names.length === 1 ? guestById(names[0])! : persona;
  const compare = names.length > 1 || /比较|区别|异同|对比|compare|difference|contrast|versus/i.test(question);
  const elaborate = /详细|展开|深入|论证|具体分析|explain in depth|in detail|elaborate|walk me through/i.test(question);
  const source = /原话|原著|原文|引文|出处|引用|哪本书|source|passage|cit(e|ation)|quot(e|ation)/i.test(question);
  const revisit = /还这么想|还成立吗|改变你的看法|change your (?:mind|answer|reading)/i.test(question);
  const revision = input.messages.length > 1 && isCorrection(question) && !/^(?:可|但)/.test(question);
  const concept = asksForConcept(question);
  const naming = !concept && /(?:起|取|想|换|叫)(?:个|一个|什么|个什么|什么样的)?名[字称]?|命名|what (?:would|should|could) .{1,25}call |(?:pick|suggest|give|choose) .{0,24}\bname\b/i.test(question);
  const task = naming || /帮我写|写一|翻译|改写(?!这个问题)|列出|算一下|总结|推荐|直接回答|^(?:hi|hello|hey)\b|^(?:你好|在吗|嗨|谢谢)[呀啊吗！!？?。\s]*$|\b(?:translate|rewrite|summari[sz]e|write me|write a|recommend|list the)\b/i.test(question);
  const responding = input.messages.length > 1 && !changesTopic(question);
  const challenge = responding && /反驳(?:一下)?你?自己|反驳(?:一下)?(?:你|自己)(?:刚才|先前|之前|起初|最初|的?第一)|推翻你|唱反调|反过来想|argue against yourself|challenge your (?:own|previous|initial|first)|argue the other side|strongest objection/i.test(question);
  const objection = responding && (challenge || revisit || /^(?:可是|可我|但|然而|不对|你误会|我不觉得|并非|恰恰相反|but\b|except\b|i disagree\b|i don['’]t (?:agree|think)|that['’]s not)|我不同意|凭什么|有个反例|为什么这么肯定|假如不是|counterexample|you(?:'re|’re| are) assuming|what if (?:i|we|that)\b/i.test(question.trim()));
  const reframe = /换个问法|怎么问|重新(?:提)?问|换个角度|重新看|改写这个问题|还能怎么看|\breframe\b|ask (?:it|this|that) differently|another way to (?:look|ask)/i.test(question);
  const teaching = elaborate || /什么是|怎么理解|解释一下|概念|例子|举个例|再举|换个场景|教我|通俗|用人话|what (?:is|does .+ mean)|explain|teach me|example|another one|plain (?:words|english)/i.test(question);
  const move: Move | undefined = task || compare || revision ? undefined :
    objection ? "object" : reframe ? "reframe" : teaching || concept ? "teach" : "observe";
  // A concrete counterexample replaces speculative interpretations. A bare
  // disagreement still needs the original answer in order to contest it.
  const correction = revision || (move === "object" &&
    /可是?我(?:是|在|要|不能|没有|已经)|其实|但是?我(?:是|在|不能)|\bi (?:really |actually |just |was |am |have |only )|^except that/i.test(question));
  return { speaker, compare, elaborate, revision, task, naming, source, question, move, correction, concept, challenge };
}

// An inference can be original. The event on which it rests cannot.
function accountBoundary(en: boolean) {
  return en
    ? "Check each claim about the person's life against their own words. Preserve the actor, relation, time, negation and degree of certainty. Questions and imagined possibilities remain open. Do not supply gestures, sensations, intentions, or causal links to make a reading work. Readings and earlier replies are interpretations, never testimony. Check hidden claims in “when you …”. Mark imaginary variations before introducing them."
    : "开口前逐项核对用到的经历。谁做的、时间、位置、彼此关系和否定都以本人原话为限。疑问、转述和假设保留原来的语气。不要补出动作、感受、用意或因果，尤其留神“你……的时候”暗中添加的前提。假设须在新细节之前说清。资料里的例子和你说过的话都不能证明对方经历过什么。缺的那一环本身就值得谈。";
}

export function readingMethod(persona: Persona, input: TurnInput, soft: boolean) {
  const en = input.language === "en";
  const { speaker, compare, revision, task, question, move } = turnStyle(persona, input);
  const firstReading = input.messages.length > 1 && handoffIndex(input.messages) === input.messages.length - 1;
  const continuation = move === "observe" && input.messages.length > 1 && !changesTopic(question);
  return !soft && !task && !compare && (firstReading
    ? independentReading(speaker, en) : conversationalMove(speaker, en, revision ? "object" : continuation ? "develop" : move));
}

// On chat-completions the action belongs next to the question. Other
// engines read their entire brief in the system message.
export function dialogueFrame(persona: Persona, input: TurnInput, sources: Retrieved[], soft: boolean, inlineMethod = true) {
  const en = input.language === "en";
  const { speaker, compare, elaborate, source, revision, task, naming, question, move, concept, challenge } = turnStyle(persona, input);
  const method = inlineMethod && readingMethod(persona, input, soft);
  const debate = compare && mentionedAuthors(question).length > 1;
  const instructions = en ? [
    englishFrame, !soft && !task && accountBoundary(en), !task && lens(speaker, true), method,
    !challenge && move === "object" && "If there is a new fact, start with it. Say exactly which inference it changes. Take the person at their word.",
    concept && "Name one apt concept, then explain it through the earlier scene in a sentence. If the fit is weak, say where it breaks down.",
    task && "Answer the request first. Let " + speaker.latin + " inform the tone, without analysing the speaker.",
    naming && "Propose an actual name in the first line, then briefly explain the choice.",
    input.voice ? "This is a call. Use one or two short spoken sentences." : !task && !elaborate && !compare && "One thought in two or three conversational sentences.",
    compare && (debate ? "Explain each view in its own terms. Say where they disagree."
      : "Make the distinction precise. Apply both terms to the same moment. Explain what changes and do not invent a dispute."),
    challenge && "If no prior reply is in view, do not reconstruct it. Otherwise test one of your own actual claims against the strongest alternative reading. State what would make the claim fail. A new wording of the same idea is not an objection.",
    elaborate && !input.voice && "Develop the argument. Give a concrete example or an objection.",
    soft && "Respond gently without advice about food or weight.",
    revision && "Accept the correction. Discuss the event itself. Never reconstruct a missing prior reply.",
    /^(correction|i meant)\b/i.test(question.trim()) && "Acknowledge only the corrected detail. No alternative dates.",
    sources.length
      ? "Use a reading only if it advances this conversation. Distinguish your interpretation from what the text supports. Paraphrase. Only the supplied works and locations can be attributed."
      : "Think freely from this perspective, drawing on general knowledge. Give your own reading without attributing it to a text. Omit all citations.",
    !sources.length && (source ? "Briefly note that the passage is unverified." : "Leave library availability unmentioned."),
  ] : [
    SHARED_FRAME, !soft && !task && accountBoundary(en), !task && lens(speaker, false), method,
    !challenge && move === "object" && "以补充的事实为起点，讲清它对问题的影响。对方说的理由按字面接受。",
    concept && "点出一个贴切的哲学概念，再用刚才的生活细节解释它。若不贴切就说清哪里对不上。",
    task && "先完成对方的请求。在措辞里保留" + speaker.short + "的语气，省去对说话者的分析。",
    naming && "第一句就给出你取的名字，再简单说为什么这样取。",
    input.voice ? "这是电话，用一两句口语接话。转写可能有同音字。" : !task && !elaborate && !compare && "用两三句口语讲透一个想法。",
    compare && (debate ? "说清各自的立场，指出分歧落在哪里。" : "把两个概念放在同一瞬间辨清。给出能区分它们的条件，别虚构人物间的争论。"),
    challenge && "只针对当前能看到的本席发言，找出被质疑的那个推断，用同一事实为相反的解释辩护，明确哪一步因此不成立。若看不到原答，不许编出自己说过什么。",
    elaborate && !input.voice && "展开论证，给一个具体例子或反例。",
    soft && SOFT_NOTE,
    revision && "以更正后的说法为准，没被更正的部分保留。看不到本席先前的回答就只谈事情本身，别追述自己的旧观点。",
    sources.length
      ? "资料合适才用。区分你对眼前事情的解读和文本的主张。用自己的话说，书名和位置只取自所给作品。札记和导读都是编辑解读。"
      : "从这个人的思路和一般知识出发自由交谈，说自己的理解。不要归到某本著作、某人原话或标注引文。",
    !sources.length && (source ? "用一句话说明原文未核实。" : "直接接话，略过资料情况。"),
  ];
  return [...instructions, question.length < 14 && openingContext(persona, input)].filter(Boolean).join("\n");
}

export function buildSystem(persona: Persona, sources: Retrieved[], soft: boolean, input: TurnInput) {
  const en = input.language === "en";
  return [
    dialogueFrame(persona, input, sources, soft),
    en ? "Use compose_turn. Put only numbers of readings actually used in sourceRefs. Use [] for your own interpretation."
      : "用 compose_turn 作答。先写 observation，再写可选的 question。sourceRefs 只填实际采用的资料序号字符串，自主解读留空。不要输出内部标记或 Markdown。",
    formatSources(sources, en),
  ].filter(Boolean).join("\n\n");
}

// Keep every client-supplied field at user privilege, including the description of an object.
export function currentMessage(input: TurnInput) {
  const { dish, memory, notes } = input;
  const context = dish || memory || notes.length
    ? `${input.language === "en" ? "Background only" : "同桌带来的材料（仅作背景）"}\n${JSON.stringify({ dish, memory, notes })}\n\n` : "";
  return context + input.messages.at(-1)!.content;
}
