// Shared by retrieval and browser-only notebook search. Each row is a facet of a
// scene. Several independent facets are stronger evidence than one repeated word.
const vocabulary: Record<string, string> = {
  rest: "休息 喘口气 歇息 闲下来 闲着 发呆 躺着 放空 放松 摸鱼 偷懒 停下来 歇会 歇下 躺平 什么都不做 什么也没做",
  holiday: "周末 周六 周日 星期六 星期日 星期天 双休 休假 放假 假期 度假 调休",
  obligation: "不得不 被迫 逼自己 命令 义务 考核 达标 任务 必须 指标 效率 自律 绩效 打卡 交差",
  guilt: "愧疚 自责 内疚 罪恶感 过意不去 没用 很废 羞愧 负罪感 白过 浪费时间 浪费生命",
  work: "上班 工作 加班 下班 公司 同事 工位 老板 领导 开会 办公室 职场 项目组",
  social: "同学 朋友圈 发动态 发帖 观众 公开 社交 合群 群聊 点赞 被看见",
  judgment: "认可 赞许 表扬 夸奖 讨好 评分 打分 眼光 评判 评价 取悦 看不起 笑话我 嫌弃 别人怎么看 让人失望 被拒绝",
  image: "镜子 镜中 倒影 照片 自拍 相机 照相 镜头 合照 录像 玻璃上 反光 长相 脸庞 那张脸",
  alien: "不像我 不像自己 认不出 陌生 认不出来 看着像 另一个我 跟想象 不一样",
  reach: "想要 渴望 盼望 追求 想买 攒钱 攒了 向往 心心念念 惦记 朝思暮想 馋了",
  acquired: "到手 拿到 拥有 实现 买到 终于 达成 如愿 得到 追到 收到 到了",
  loss: "空虚 没意思 空落 索然无味 失落 无聊 不稀罕 没那么想 不想 兴趣全无 就腻",
  request: "随便 都行 无所谓 都可以 替我 你来选 你决定 由你 要求 想让他 想让她 不懂我",
  voice: "开口 说出 说不 话到嘴边 说了 说着 说完 讲着 脱口而出 口误",
  unsaid: "没事 算了 沉默 停顿 说不出口 咽回去 改口 欲言又止 口头禅",
  writing: "写信 写作 写下 写着 写到 写日记 写出来 打草稿 动笔 落笔 敲字",
  discovery: "才明白 才发现 才知道 想明白 想清楚 理清 思路 想说 要说 想法 思绪",
  routine: "顺手 不知不觉 自动 不经意 不由自主 不假思索 下意识 无意识 肌肉记忆 本能 闭着眼 条件反射 没反应过来 自己就",
  motion: "伸手 手指 手上 手心 手腕 脚步 脚下 双脚 身体 掏出 摸到 按下 盲打 转弯 骑车 弹琴 弹那 握住 拐进 钥匙 门禁 工牌",
  setting: "两杯 两只杯 两个杯 第二只杯 两份 两副 两双 一双筷 一副碗 两人份 两个人的份 留饭 留座",
  changed: "搬走 搬出 分开 分手 离开 去世 不在了 一个人住 只有我 只剩我 独居 还是会 依然 仍然 又冲 又泡 又煮 又做 又摆 又拿 又倒 又多 照旧 习惯性",
  home: "回家 搬家 离家 老家 新家 故乡 住处 旧居 家乡 出租屋 租房 老房子 老街",
  navigation: "远近 远了 近了 更近 更远 绕路 车站 路口 回去 认路 迷路 方向 走错 地图 公里",
  tactile: "握手 握住 皮肤 掌心 触摸 触碰 碰到 摸到 相碰 抚摸 拥抱 牵手 温度 手背",
  sound: "听到 听见 耳边 嗓音 琴声 声响 声音 噪音 雨声 回响",
  color: "颜色 灰色 蓝色 红色 色彩 明亮 昏暗 亮色 蓝调 光线 光滑 粗糙 气味 味道 味儿 香味",
  music: "唱片 曲子 歌声 音乐 节拍 音符 旋律 和弦 听歌 乐曲 乐章 余音",
  duration: "刚刚 过去 前一秒 上一刻 下一秒 停了 结束了 刚才 残留 还在 久久 持续 很久 散场 等待 时间",
  attention: "注意 专注 分心 走神 忽略 没听见 突然发现 没注意 视而不见 只听 只看 背景 留意",
  perspective: "正面 背面 侧面 另一面 另一边 看不见 看不到 角度 视角 轮廓",
  absent: "想念 想起 思念 牵挂 怀念 记挂 思慕 想象 不在场 不在身边 已经离开 去世",
  language: "意思 词语 含义 这个词 措辞 符号 记号 所指 字面 听懂 理解彼此",
  belief: "明知道 明明知道 不相信 都知道 心知肚明 装作 假装 心里清楚 信以为真 表面上",
  ritual: "照办 照做 还是会 还是要 每天 走流程 走过场 配合 遵守 仪式 形式主义",
  movie: "电影 剧情 影院 银幕 喜剧 电视剧 追剧 配音 旁白 笑声",
  product: "消费 商品 购物 付款 买东西 咖啡因 无糖 低脂 零卡 脱脂 消费主义",
};

const groups = Object.entries(vocabulary).map(([key, words]) => [key, words.split(" ")] as const);

// Both the notebook and concept matcher use these cues. Match whole words
// before scoring combinations, so "rest" never matches "interest".
const english: Record<string, RegExp> = {
  rest: /\b(resting|rest|relax(?:ing)?|doing nothing|taking it easy|lie in|slept in|lazy)\b/i,
  holiday: /\b(weekends?|sundays?|saturdays?|days? off|vacation|holidays?)\b/i,
  obligation: /\b(supposed to|have to|must|productive|productivity|performance review|obligation)\b/i,
  guilt: /\b(guilt|guilty|ashamed|wasted (?:the|my) day|wasting time|feel bad)\b/i,
  work: /\b(workplace|office|colleagues?|boss|my job|coworkers?|working late)\b/i,
  social: /\b(classmates?|group chat|followers|posted|social media)\b/i,
  judgment: /\b(judged|approval|validation|praise|disappoint|please everyone|let them down)\b/i,
  image: /\b(mirror|selfie|photos?|photographs?|reflection|portrait)\b/i,
  alien: /\b(a stranger|unfamiliar|recognize myself|recognise myself|someone else)\b/i,
  reach: /\b(wanted|longed for|saved up|chasing|dreamed of)\b/i,
  acquired: /\b(got it|finally|won|arrived|achieved|promoted)\b/i,
  loss: /\b(bored|empty|lost interest|no longer care|nothing left)\b/i,
  unsaid: /\b(unspoken|kept quiet|stopped myself|said nothing|never mind)\b/i,
  writing: /\b(journal|diary|draft|writing|wrote it down)\b/i,
  discovery: /\b(realised|realized|found out|figured out|understood)\b/i,
  routine: /\b(by habit|out of habit|automatically|muscle memory|without thinking|by instinct)\b/i,
  motion: /\b(fingers?|wrists?|hands|reached|reaching|grasped|footsteps|typing)\b/i,
  setting: /\b(two cups|two mugs|second cup|coffee for two|breakfast for two|two plates)\b/i,
  changed: /\b(moved out|left me|again|broke up|split up|passed away|live alone|still)\b/i,
  home: /\b(moved house|old neighbourhood|hometown|way home|walk home|old apartment)\b/i,
  navigation: /\b(blocks away|route|shortcut|turn left|got lost|directions)\b/i,
  tactile: /\b(touch(?:ed|ing)?|skin|palm|holding hands|warm mug)\b/i,
  sound: /\b(hear|heard|sound|noise|loud|voice|ringing)\b/i,
  color: /\b(colou?rs?|smell|bright|scent|aroma|sunlight)\b/i,
  music: /\b(melody|music|song|last note|chord|tune|rhythm)\b/i,
  duration: /\b(ended|stopped|lingers?|next moment|still|faded)\b/i,
  attention: /\b(noticed|focus|attention|distracted|tuned out)\b/i,
  perspective: /\b(hidden side|different angle|back of the cup|viewpoint)\b/i,
  absent: /\b(missing someone|miss (?:her|him|them|my)|absent friend|far away)\b/i,
  language: /\b(same word|same sentence|meaning|misunderstanding)\b/i,
  belief: /\b(nobody believes|we all know|pretending|know better)\b/i,
  ritual: /\b(go along|play along|going through the motions|every day|ritual)\b/i,
  movie: /\b(movies?|cinema|sitcom|laugh track|canned laughter|films?)\b/i,
  product: /\b(decaf|decaffeinated|sugar.free|fat.free|alcohol.free)\b/i,
};

export function topics(text: string) {
  return new Set(groups.filter(([key, words]) => words.some(word => text.includes(word)) ||
    english[key]?.test(text)).map(([key]) => key));
}

export function recurringTheme(text: string, topic: string) {
  const matches = vocabulary[topic].split(" ").filter(term => text.includes(term));
  return matches.filter(term => !matches.some(other => other !== term && other.includes(term))).length >= 2;
}

const scenes: Record<string, string[]> = {
  享受的命令: ["rest", "holiday", "obligation", "guilt", "work"],
  大他者: ["judgment", "social"],
  镜像阶段: ["image", "alien"],
  欲望的原因: ["reach", "acquired", "loss"],
  "需求、要求与欲望": ["request"],
  能指与停顿: ["voice", "unsaid"],
  说话与思想: ["writing", "discovery", "voice"],
  身体图式与习惯: ["routine", "motion"],
  习惯身体与当下身体: ["setting", "changed", "routine"],
  生活空间: ["home", "navigation"],
  触摸与被触摸: ["tactile", "motion"],
  感官之间: ["color", "sound"],
  内时间意识: ["music", "duration"],
  注意与背景: ["attention", "sound"],
  知觉的侧面: ["perspective"],
  意向性: ["absent"],
  表达与含义: ["language"],
  犬儒与意识形态: ["belief", "ritual"],
  电影里的幻想: ["movie"],
  去咖啡因的咖啡: ["product"],
};

// Ambiguous cues need a second signal before they can introduce a concept.
const weak = new Set(["setting", "changed", "work", "social", "alien", "reach", "acquired", "loss", "discovery", "voice",
  "duration", "sound", "ritual", "navigation", "color", "belief"]);
export function sceneScore(section: string, found: Set<string>) {
  if (section === "习惯身体与当下身体" && !found.has("setting")) return 0;
  const overlap = scenes[section]?.filter(t => found.has(t)) ?? [];
  if (!overlap.length || (overlap.length === 1 && weak.has(overlap[0]))) return 0;
  return overlap.length === 1 ? 4 : 8 * (overlap.length - 1);
}
