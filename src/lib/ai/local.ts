import type { Persona } from "../personas";
import type { Retrieved } from "../rag/types";
import type { TurnInput } from "./contract";
import { findBanned } from "../safety";

const replies = {
  husserl: [
    "我在意的是它刚出现的那一瞬。那时你还没来得及给它取名字。",
    "注意力有个有趣的脾气。一旦望向窗外，方才还清楚的杯沿就悄悄退到了背景里。",
    "谈话稍微停了一下，前一句却还留在耳边。过去的声音是怎样留在此刻的呢？",
    "同一件事，再看一遍，已有一处细节和刚才不同。你发现了吗？",
  ],
  lacan: [
    "我想让你这句话在桌上多停一会儿。把最后一个词拿掉，意思会变吗？",
    "同一句话，说给我听和说给自己听，大概有两种声调。",
    "你开口以前，心里有没有一个已经在听的人？",
    "刚才的停顿也算一句话。我们可以把句号放在那里。",
  ],
  zizek: [
    "想象一下，把这一幕拍成电影，背景里响起罐头笑声。奇怪的是，我们会立刻换一种眼光看它。",
    "咖啡馆也有自己的小规矩。明明付过账了，坐久了却忍不住再点点什么。是谁在催呢？",
    "要是把这句话印在广告上，谁会最乐意出钱？",
    "有趣的地方在于，人人都能说出这套游戏的荒谬之处，游戏却照常开场。",
  ],
  "merleau-ponty": [
    "我听着，手不知不觉就搭到了桌沿。一个人听别人说话，连坐姿都会跟着变。",
    "有时候身体已经朝一个方向转过去，念头才刚刚追上来。",
    "换到对面的椅子，光就落在另一边了。同一个房间，忽然有了不同的远近。",
    "如果用一个手势来替代刚才那句话，你会想到什么动作？",
  ],
};

export function localReply(guest: Persona, input: TurnInput, sources: Retrieved[], soft: boolean) {
  const user = input.messages.filter(m => m.role === "user");
  const text = user.at(-1)!.content;
  const response = (text: string, used = false) => ({ text, refs: used ? ["1"] : [] });
  if (soft) return response("听起来，这会儿连说出这句话都很费力。我在这里坐一会儿。");
  if (input.notes.length && !findBanned(input.notes[0]).length) {
    const line = input.notes[0].slice(0, 60).replace(/[。！？，；\s]+$/, "");
    return response(`手记里有一句「${line}」。今天重读它，哪一个词听起来和当时不同？`);
  }
  if (input.memory && (user.length === 1 || /桌上|物件|它/.test(text))) {
    return response(`${input.memory.object}放在这里，桌面就有了一个中心。先看见它的是哪一面？`);
  }
  if (input.dish?.colors.length && /照片|颜色|桌上|这张/.test(text)) {
    return response(`照片里那抹${input.dish.colors[0]}，在眼前的光线下也一样吗？`);
  }
  if (sources[0]?.meta.license === "original-summary") {
    const lines = sources[0].text.split(/(?<=。)/).filter(Boolean);
    return response(lines[(user.length - 1) % lines.length], true);
  }
  if (guest.id === "husserl") {
    if (/悬置|判断|不该/.test(text)) return response("悬置，就像先给「应该」加一对括号。它还在纸上，我们却可以先读其余的字。");
    if (/光|颜色|窗外/.test(text)) return response("我也看见了。窗边那片光落在杯沿上，亮得发白。你先看见的是光，还是被它照亮的东西？");
    if (/时间|多久|味道|咖啡/.test(text)) return response("尝到的滋味变了，先前那一点却还留着。就像一支曲子，前一个音还没有完全离开。");
  }
  const lines = replies[guest.id];
  return response(lines[(user.length - 1) % lines.length]);
}
