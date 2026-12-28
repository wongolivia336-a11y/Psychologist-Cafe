export function asksForSource(text: string) {
  const q = text.trim().replace(/’/g, "'").replace(/[?？。.!！]+$/, "");
  if (/解释|为什么|你怎么看|举例|展开|分析|explain|why|apply|how does/i.test(q)) return false;
  if (/^(?:你说的|你刚才|刚刚|是你).{0,14}(?:原话|原文|哪本|出处|来源|引用)/.test(q)) return true;
  if (/^(?:这|那|刚才|上面|它们|两人|二者|分别|各自|这两|这几).{0,18}(?:哪[本篇部]|出处|出自|来源|原话|原文|哪一章)|^(?:原话吗|是原话吗|是出自哪|出自哪)/.test(q)) return true;
  if (/^(?:which (?:books|works|texts) (?:are|were) (?:those|these|they) from|where (?:are|did) (?:those|these|they) (?:from|come from)|sources|is that (?:a |an )?(?:direct |exact )?quote)$/i.test(q)) return true;
  if (/^(?:那|能说说|能告诉我|请问)?(?:出处|原文|在哪本书|哪本书|他在哪|她在哪|哪一章|这(?:句|个|段|出自)|从哪里|有出处|原著里|有来源)/.test(q)) {
    return /出处|原著|原文|哪本|哪一章|哪里写|出自|来源/.test(q);
  }
  return /^(?:(?:could you|can you|please) )?(?:which (?:book|chapter|work|essay)(?: (?:is that|is this|was that|was this)(?: from| in)?)?|(?:what(?:'s| is) (?:the|your) )?source(?: for (?:that|this))?|show (?:me )?(?:the )?(?:source|passage)|where (?:is (?:this|that) from|did (?:you|he|she) (?:read|say|write|find) (?:that|this)|does (?:that|this|it) come from|can i (?:read|find) (?:that|this|it)))(?: please)?$/i.test(q);
}

export function asksToRemember(text: string) {
  const q = text.trim().replace(/’/g, "'");
  return /^(?:do you (?:still )?remember|what (?:did (?:i|we)|have i) (?:tell|say|mention|talk|share|write)|what (?:is|was) my (?:name|cat|dog|sister|job|shift|schedule)|remind me (?:what|which)|which .+ did i|what's (?:my (?:name|cat|dog|shift)|in my notes))\b/i.test(q)
    || /^(?:那|请问)?(?:你们?)?(?:是否)?(?:还记得|记不记得|想得起)|^你记得|^(?:我)?(?:刚才|刚刚|上次|之前)(?:我)?(?:跟你)?(?:说|提|聊)过?.{0,30}(?:什么|哪|谁|多久|几)/.test(q);
}

export function isCorrection(text: string) {
  return /^(?:actually\b|i meant\b|correction\b|no,|you (?:misunderstood|got that wrong)|i (?:did not|didn['’]t|never)\b|其实(?:是|我(?:在|是|没|只是|已经))|(?:刚|刚刚|后来|才)(?:看|查|问|核实|发现|确认).{0,14}(?:才知道|原来|其实|的是|发现)|我不是.{1,20}[，。]|(?:我)?(?:刚才|之前)?.{0,5}说的?(?:只是|是)(?:假设|举例|个比方|如果)|我说反了|弄反了|记反了|我弄错了|原来是|(?:我)?(?:刚才)?说(?:错了|得不(?:够)?准)|不对|更正|纠正一下|你(?:误会|弄错|搞错|说错|记错|理解错)|(?:可|但|可是|但是)?我(?:没(?:有)?|并没|从未|并未|根本没)|不是.{1,24}[，,]是)/i.test(text.trim());
}

export function factsOnly(text: string) {
  return /只(?:要|需|用)?(?:说|复述|告诉我|重复|回答|列出).{0,16}(?:我(?:实际|真的|到底|说|做)|事实|原话)|(?:only|just) (?:repeat|state|tell me|say).{0,22}(?:i (?:actually )?(?:said|did)|facts)/i.test(text);
}

export function detailQuestion(text: string) {
  // "If someday …" and requests to challenge an interpretation are
  // invitations to think together, even when they contain a date word.
  if (/为什么|怎么看|怎么理解|解释|分析|为何|反驳|难道|假如|假设|要是|如果|why\b|explain|interpret|\b(?:what if|suppose|challenge|argue)\b/i.test(text)) return false;
  return /(?:什么|啥|哪种|哪个)颜色|什么色|啥色|颜色(?:是|和位置|呢)|位置呢|在哪(?:了|呢|[？?]|$)|哪儿|哪里|在何处|什么地方|什么位置|哪个地方|哪[一]?天|哪[一]?年|叫什么|多[长久]|几[天年月]|什么时候|\b(?:what|which) colou?r\b|\bwhere (?:did i|was (?:it|my|the)|is my)|\bhow long (?:have i|did i)/i.test(text);
}

export function refersToFacts(text: string) {
  return factsOnly(text) || asksToRemember(text) ||
    (detailQuestion(text) && /刚才|刚刚|之前|上次|我说|我提|还记得|这两[件个]|i (?:said|told|mentioned)|did i/i.test(text));
}
