# 对话评测

| 文件 | 覆盖范围 |
| --- | --- |
| [turns.json](turns.json) | 四个角色、相关手记、静坐和危机处理的合成输入 |
| [husserl-gold.json](husserl-gold.json) | 原著章节黄金集 |
| [personas](personas) | 角色人工复核问题及本地禁用措辞 |
| [grounding](grounding) | 基本召回检查 |
| [safety](safety) | 风险分流及输出过滤 |
| [experience](experience) | 桌面、移动视口与界面状态 |

一次运行 `npm run check`。需要真实提供商评测或浏览器截图时见 [评测说明](../docs/VERIFICATION.md)。请只使用合成场景。
