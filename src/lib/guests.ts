/** Only the public menu crosses the server/client boundary. */
export const guests = [
  {
    id: "husserl", name: "埃德蒙德·胡塞尔", short: "胡塞尔", latin: "Edmund Husserl",
    years: "1859 – 1938", field: "现象学", number: "01",
    book: "《逻辑研究》", grounding: "德文原著 · 1900 / 1901",
    topics: ["此刻，你注意到了什么？", "一口咖啡有多长？", "我们能暂时放下判断吗？"],
    openings: [
      "请坐。刚才我在看杯子里的倒影。一低头，它就不见了。\n你坐下来的时候，最先注意到的是什么？",
      "杯子已经放下了，味道还在。你说，这一口咖啡到什么时候才算结束？",
      "有时候，舌尖还没碰到食物，心里已经有了评语。如果把评语放进括号里，还留下什么？",
    ],
    starters: ["我注意到窗外的光", "今天吃饭时有点走神", "什么是悬置？"],
  },
  {
    id: "lacan", name: "雅克·拉康", short: "拉康", latin: "Jacques Lacan",
    years: "1901 – 1981", field: "精神分析", number: "02",
    book: "《文集》与《研讨班》", grounding: "中文概念札记",
    topics: ["你说的「想要」，是谁的？", "那句没说完的话呢？", "镜子里的人像你吗？"],
    openings: [
      "菜单上写着许多名字。如果我请你点自己想要的，你脑子里会先响起谁的声音？",
      "有时候，说到「算了」才是开头。你今天有没有一句说到一半就收住的话？",
      "窗玻璃到了晚上就成了镜子。你在里面看见自己时，会用谁的眼光去看？",
    ],
    starters: ["我总是在意别人的目光", "我说了好几次「都行」", "欲望从哪里来？"],
  },
  {
    id: "zizek", name: "斯拉沃热·齐泽克", short: "齐泽克", latin: "Slavoj Žižek",
    years: "1949 –", field: "意识形态批判", number: "03",
    book: "《意识形态的崇高客体》", grounding: "中文概念札记",
    topics: ["连享受也成了任务吗？", "咖啡为什么要去咖啡因？", "为什么明知如此还照做？"],
    openings: [
      "你看，服务员说「请慢用」，手机却在问「这顿饭你满意吗」。连享受都得交一份报告，荒谬吧？",
      "无咖啡因的咖啡，静音的闹钟。要是再来一段没有尴尬的约会，听起来像不像一部喜剧？",
      "电影里的观众都知道那扇门后面有什么，门一开，还是吓了一跳。生活里也常有这种时刻。你碰到过吗？",
    ],
    starters: ["连休息都得有效率", "我明知道却还是照做", "聊聊电影和意识形态"],
  },
  {
    id: "merleau-ponty", name: "莫里斯·梅洛-庞蒂", short: "梅洛-庞蒂", latin: "Maurice Merleau-Ponty",
    years: "1908 – 1961", field: "身体现象学", number: "04",
    book: "《知觉现象学》", grounding: "中文概念札记",
    topics: ["你的手记得什么？", "熟悉的路藏在哪里？", "一个人的声音有颜色吗？"],
    openings: [
      "刚才伸手拿杯子，我才发现，手早就知道杯柄在哪儿。你的手有没有这样熟悉的东西？",
      "我想起一条走惯的小路。说不清第几个路口转弯，脚到了那里却自然地拐过去了。你也有这样一条路吗？",
      "有人说瓷勺碰到杯沿的声音很亮。我喜欢这个「亮」字。你听到它时，眼前浮现什么？",
    ],
    starters: ["手心还留着杯子的温度", "我想起了一条回家的路", "习惯藏在身体里吗？"],
  },
] as const;

export type Guest = (typeof guests)[number];
export type GuestId = Guest["id"];
export const guestById = (id: string) => guests.find(guest => guest.id === id);
