import { guestById, type GuestId } from "./guests";
import { englishNotes } from "./english-notes";
import type { Retrieved } from "./rag/types";

function work(author: GuestId, title: string, en: string, year: number | undefined, url: string) {
  return { author, title, en, year, url };
}
const books = {
  age: work("beauvoir", "老年", "The Coming of Age", 1970, "https://web.flu.cas.cz/scan/323538117.pdf#page=2"),
  anxiety: work("lacan", "研讨班第十卷：焦虑", "Seminar X · Anxiety", 1963, "https://practices.digital/assets/pdf/anxiety-lacan.pdf#page=109"),
  interpassivity: work("zizek", "互被动的主体", "The Interpassive Subject", undefined, "https://www.lacan.com/zizek-pompidou.htm"),
  ethics: work("beauvoir", "模棱两可的伦理学", "The Ethics of Ambiguity", 1947, "https://www.marxists.org/reference/subject/ethics/de-beauvoir/ambiguity/ch02.htm"),
  sex: work("beauvoir", "第二性", "The Second Sex", 1949, "https://www.marxists.org/reference/subject/ethics/de-beauvoir/2nd-sex/introduction.htm"),
  mirror: work("lacan", "镜像阶段", "The Mirror Stage", 1949, "https://english.hku.hk/staff/kjohnson/PDF/LacanMirrorStageECRITS.pdf"),
  speech: work("lacan", "言语和语言在精神分析中的功能和领域", "The Function and Field of Speech and Language in Psychoanalysis", 1953, "https://web-facstaff.sas.upenn.edu/~cavitch/pdf-library/Lacan_Function_and_Field_of_Speech.pdf"),
  desire: work("lacan", "菲勒斯的意义", "The Signification of the Phallus", 1958, "https://lacanianworksexchange.net/wp-content/uploads/2023/06/19580509TheSignificationofthePhallusLacanTransSheridan.PDF.pdf#page=4"),
  perception: work("merleau-ponty", "知觉现象学", "Phenomenology of Perception", 1945, "https://voidnetwork.gr/wp-content/uploads/2016/09/Phenomenology-of-Perception-by-Maurice-Merleau-Ponty.pdf"),
  visible: work("merleau-ponty", "可见的与不可见的", "The Visible and the Invisible", 1964, "https://nupress.northwestern.edu/9780810104570/the-visible-and-the-invisible/"),
  sublime: work("zizek", "意识形态的崇高客体", "The Sublime Object of Ideology", 1989, "https://xenopraxis.net/readings/zizek_sublimeobject.pdf"),
  may: work("zizek", "你可以！", "You May!", 1999, "https://www.lacan.com/zizek-youmay.htm"),
  coffee: work("zizek", "一杯低因现实", "A Cup of Decaf Reality", 2004, "https://www.lacan.com/zizekdecaf.htm"),
};

// Keep our interpretation and the exact words of the cited English edition separate.
type Guide = [book: keyof typeof books, location: string, locationEn: string, zh: string, en: string, quote?: string, pdfPage?: number];
const guides: Record<string, Guide> = {
  "老年与未来": ["age","第二部第六章 · 时间、活动与历史","II.6 · Time, activity, history",
    "读这一章时，区分日历上剩下的时间和一个人仍被允许计划的未来。退休以后，谁还愿意等她完成一项长久的工作？",
    "Separate the time left on a calendar from the future one is allowed to plan. After retirement, who is prepared to wait for her work to come to fruition?"],
  "欲望的原因": ["anxiety","第八讲 · 欲望的原因","VIII · The Cause of Desire",
    "拉康换了个方位来谈欲望。追到手的是眼前的某样东西，催人去追的那一点会在哪里？",
    "Notice Lacan’s spatial metaphor. You can point to the prize ahead of you. Where would you locate what set the pursuit in motion?",
    "the object lies behind desire"],
  "电影里的幻想": ["interpassivity","祈祷轮与录制的笑声","The prayer wheel and the laugh track",
    "把替人祈祷的转经筒和情景喜剧的笑声放在一起读。连放松时的反应也能有人代劳吗？",
    "Read the prayer wheel alongside the sitcom. How far can we delegate even the passive experience of enjoying a show?",
    "the signifier itself in its external materiality"],
  "处境中的自由": ["ethics","第二部 · 个人自由与他人","II · Personal Freedom and Others",
    "对照冒险家和热情者。一个人能把计划执行到底，仍可能把他人当成工具。这个选择给谁留下了下一步？",
    "Compare the adventurer and the passionate person. Resolute action can still turn another person into a means. Whose next move remains possible?"],
  "向他人发出邀请": ["ethics","第二部 · 结尾的相互自由","II · Freedom and reciprocity",
    "结尾把我对自由的要求引向别人。对方若真能自由回答，合作的结果就不能由我预定。",
    "If an invitation leaves the other free to answer, its outcome cannot be guaranteed.",
    "To will oneself free is also to will others free."],
  "作为他者": ["sex","第一卷 · 导言","I · Introduction",
    "留意导言里的比较方向。谁的处境被当作普遍的人类处境，谁开口前得先报出性别？",
    "Track the direction of comparison. Who can present a situated view as universal, and who must first declare a sex?",
    "He is the Subject, he is the Absolute – she is the Other."],
  "成为女人": ["sex","第二卷 · 形成期 · 童年","II · Childhood",
    "追踪一个女孩被允许活动的空间，以及她何时开始从旁人的目光看自己。",
    "Follow how a child is allowed to move through space and when she learns to see herself through the gaze of others."],
  "镜像阶段": ["mirror","苏黎世报告 · 认同","Zurich paper · Identification",
    "把孩子对镜像的欣喜和仍需支撑的身体放在一起读。先在外面看见完整的我，认同和疏离就可能同时发生。",
    "Read the child’s delight alongside the support still needed to stand. An image of bodily unity arrives from outside.",
    "the transformation that takes place in the subject when he assumes an image"],
  "大他者": ["speech","第一节 · 言说的听者","I · Speech and its addressee",
    "即使面对沉默，言说也在等待回应。听者实际说什么，和说话者借谁的尺度衡量自己，可以不同。",
    "Distinguish an actual listener from the position whose authority a speaker anticipates.",
    "And all speech calls for a reply."],
  "能指与停顿": ["speech","第三节 · 会谈的中止与标点","III · Punctuation and the session",
    "拉康借会谈在哪里结束，讨论一个切口怎样改写前文的分量。试把停顿前移，哪个词突然变重？",
    "The ending of a session can change what preceded it. Move the pause and listen for the word that acquires weight.",
    "a punctuation in his progress"],
  "需求、要求与欲望": ["desire","需要与爱的要求","Need and the demand for love",
    "当要求指向某个人，给出的东西也带着对方是否回应的意味。留意满足需要和要求爱之间的差额。",
    "Once a need is addressed to someone, a gift also carries the question of a response. Listen for the gap between satisfaction and a demand for love.",
    "desire is neither the appetite for satisfaction, nor the demand for love"],
  "身体图式与习惯": ["perception","第一部第三章 · 身体的空间性与运动","I.3 · Bodily spatiality and motility",
    "把打字员与盲杖的例子并读。一个工具怎样从手里的东西变成探知街道的方式？",
    "Read the typist alongside the blind person’s cane. A tool can become a way of finding one’s bearings.",
    "It is knowledge in the hands"],
  "习惯身体与当下身体": ["perception","第一部第一章 · 身体作为对象","I.1 · The body as object",
    "作者从幻肢经验追问一个曾经能完成的动作怎样继续组织眼前的世界。两只咖啡杯是编者的日常类比。",
    "The phantom limb raises a question about gestures that outlast their conditions. The coffee cups are our everyday analogy.",
    "the habit-body and that of the body at this moment"],
  "生活空间": ["perception","第二部第二章 · 空间","II.2 · Space",
    "读深度与方向时，区分可丈量的间隔和走过去所需的努力。",
    "In the discussion of depth and orientation, distinguish the interval one measures from the effort a slope calls for."],
  "感官之间": ["perception","第二部第一章 · 感觉","II.1 · Sense experience",
    "联觉的讨论追问各感官怎样通向同一对象。形容颜色刺耳时，跨过去的是两门词汇还是两种经验？",
    "When a colour is loud, what crosses over between the senses? Follow the discussion of synaesthesia."],
  "说话与思想": ["perception","第一部第六章 · 身体作为表达与言语","I.6 · The body as expression and speech",
    "留意说惯了的词与第一次说出某个想法的动作之间的区别。",
    "Contrast established expressions with the act of bringing something to speech for the first time."],
  "触摸与被触摸": ["visible","交织 · 交错","The Intertwining — The Chiasm",
    "左右手可以轮换触摸者的位置。两种角色即将重合，却总有一点错开。",
    "The two hands can trade roles. Attend to the interval when touching and being touched seem about to coincide and slip apart."],
  "享受的命令": ["may","允许如何成为命令","Permission and the injunction",
    "比较禁止享乐的权威与要求享乐的权威。后者把是否真心喜欢也纳入了考核。",
    "Compare an authority that forbids enjoyment with one that assesses whether you enjoyed yourself enough.",
    "the obscene father who enjoins it"],
  "去咖啡因的咖啡": ["coffee","商品清单","The list of products",
    "文章从饮品推到虚拟经验。每次去掉麻烦的成分，承诺保留的体验还剩多少？",
    "Follow the subtraction from drinks to virtual experience. What remains of the promised experience?",
    "coffee without caffeine, cream without fat, beer without alcohol"],
  "犬儒与意识形态": ["sublime","第一章 · 犬儒主义作为意识形态形式","Ch. 1 · Cynicism as a form of ideology",
    "齐泽克讨论斯洛特戴克时把问题从知道转向做。看穿说辞之后，哪个重复的动作仍让秩序照常运行？",
    "In his discussion of Sloterdijk, Žižek shifts attention from knowing to doing. Which repeated act keeps the arrangement going?",
    "The cynical subject is quite aware of the distance between the ideological mask and the social reality", 56],
  "崇高客体": ["sublime","第三章 · 你要什么？","Ch. 3 · Che vuoi?",
    "读命名和认同时，追踪不同诉求怎样被同一个词暂时缝合。",
    "In the discussion of naming and identification, follow how one term can temporarily bind different demands.", undefined, 126],
};

export const workTopics = Object.keys(guides);
export function guide(section: string, en = false): Retrieved | undefined {
  if (!Object.hasOwn(guides, section)) return;
  const [key, locus, location, zh, english, quote, pdfPage] = guides[section];
  const book = books[key];
  const guest = guestById(book.author)!;
  const edition = section === "成为女人" ? "https://newuniversityinexileconsortium.org/wp-content/uploads/2021/07/Simone-de-Beauvoir-The-Second-Sex-Jonathan-Cape-1956.pdf#page=272" : book.url;
  const url = pdfPage ? `${edition}#page=${pdfPage}` : edition;
  return {
    id: guest.id + "-work-" + key + "-" + section, philosopher: guest.id,
    section: en ? location : locus, text: en ? english : zh, score: 1, via: ["concept"],
    tags: [section, englishNotes[section].title, book.title, book.en],
    meta: { title: en ? book.en : book.title, author: en ? guest.latin : guest.name,
      year: book.year, translator: key === "perception" ? "Colin Smith" : undefined,
      sourceId: key, sourcePage: url, quote, lang: en ? "en" : "zh", license: "reading-guide" },
  };
}
