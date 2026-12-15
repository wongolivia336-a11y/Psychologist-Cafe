# 在场的视觉与交互

白天像一本摊开的书。窗景沿右边出血，左侧的日期问候、主标题和入座按钮共享一根竖线。四张肖像选用一致的裁切和不同的纸色。入座后，人物、话语和书页各有自己的位置。夜间，窗景改为浅色刻线，人物继续用深墨印在稍暗的纸面上。

- 场景取意于巴黎 [Café de Flore](https://cafedeflore.fr/) 的咖啡馆文化。编号、标题层次与连续书封的秩序参考了 [Willy Fleckhaus 为 Suhrkamp 所做的设计](https://www.suhrkamp.de/thema/willy-fleckhaus-und-der-suhrkamp-verlag-b-4029)。
- 标题使用本地托管的 Noto Serif SC，西文斜体使用 Cormorant Garamond。正文使用系统字体。纸色、字色、对比和动效在 [appearance.ts](../src/lib/appearance.ts) 中定义。
- 桌面横向四席，窄屏改两列。对话页在手机上把人物移到页头，消息区独立滚动，输入框保留在视口内。用户向上读旧消息时暂停跟随滚动。
- [插画生成记录](ASSET_PROMPTS.md) 保存了构图、工具与原始提示词。成品为两张本地 WebP，人物合在一张方形版上。窗外雨声由浏览器 Web Audio 实时合成。

## 编辑参考

拉康与梅洛-庞蒂的概念说明参考 Stanford Encyclopedia of Philosophy 的 [Jacques Lacan](https://plato.stanford.edu/entries/lacan/) 和 [Maurice Merleau-Ponty](https://plato.stanford.edu/entries/merleau-ponty/)。每位谈话者的开场与对白均为创作。
