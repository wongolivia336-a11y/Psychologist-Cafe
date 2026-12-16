# 在场的视觉与交互

默认画面由巴黎街景、三幅丝网印刷肖像、桌沿、花瓶和咖啡叠放而成。首页以波伏瓦为主位。点击姓名可选任意一席或「全部视角」。桌上的开场白是编辑写的提问，仅在首次发送时提供给模型作语境。检索始终使用用户自己的话。

- [圆桌组件](../src/components/RoundTable.tsx) 在同一条椭圆上画出桌沿、唱纹、刻度和席位标记。桌上的花、书、咖啡和输入栏都固定在读者一侧。移动端只给主位保留完整的肖像。
- [交互](../src/components/useTurntable.ts) 采集最近 95 毫秒的指针位移，触控板使用系统传入的横向滚动量。松开指针后，[运动函数](../src/lib/turntable.ts) 先按指数衰减速度，再按临界阻尼收拢到整数席位，位置和速度在两段交界处连续。再次按下可接管当前位置。减少动态时直接停靠。
- 对话开始后由正文接过大部分高度，读者上滑时暂停自动追随。中文标题使用本地 Noto Serif SC，正文使用系统字体。主题、对比度和动态偏好在 [appearance.ts](../src/lib/appearance.ts) 中维护。
- 语音听写使用浏览器的 SpeechRecognition。实时文本追加在原稿后，取消恢复原稿，结束听写后仍需手动发送。无此接口时可继续打字。
- 美术素材由 ImageGen 按定稿分层生成，压缩为 WebP 存在 [cafe](../public/assets/cafe)。肖像是印刷风格的创作，人物、对话和巴黎街景的组合属于虚构场景。

## 编辑参考

札记由项目自行撰写。相关词条包括 Stanford Encyclopedia of Philosophy 的 [Simone de Beauvoir](https://plato.stanford.edu/entries/beauvoir/)、[Edmund Husserl](https://plato.stanford.edu/entries/husserl/)、[Jacques Lacan](https://plato.stanford.edu/entries/lacan/) 和 [Maurice Merleau-Ponty](https://plato.stanford.edu/entries/merleau-ponty/)。
