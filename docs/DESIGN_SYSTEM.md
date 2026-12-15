# 在场的视觉与交互

页面围绕同一个输入框展开。首屏保留一句问题和地平线。对话开始后，风景退场，问题和回复留在同一条阅读栏里。书名、来源和手记都可以按需展开。

- 首页主栏最大宽度为 740 像素。中文标题使用本地 Noto Serif SC，正文使用系统字体。主题、对比度和动态偏好在 [appearance.ts](../src/lib/appearance.ts) 中维护。
- 桌面端使用宽幅山径图。手机竖屏使用单独构图，保留远处的行人和柏树。深色模式降低亮度和饱和度。开启减少动态后，位移和淡入停用。
- 知识库按作者和关键词查找。选中问题后仍可编辑。连续点击「随机一问」不会立刻重复，原稿可通过撤销按钮找回。
- [插图记录](ASSET_PROMPTS.md) 收录工具、原始提示词与成品路径。

## 编辑参考

札记由项目自行撰写。相关词条包括 Stanford Encyclopedia of Philosophy 的 [Edmund Husserl](https://plato.stanford.edu/entries/husserl/)、[Jacques Lacan](https://plato.stanford.edu/entries/lacan/) 和 [Maurice Merleau-Ponty](https://plato.stanford.edu/entries/merleau-ponty/)。
