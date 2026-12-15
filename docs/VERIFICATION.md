# 回归与评测

在仓库根目录执行 `npm ci`、`npm run check`、`npm run build`。后两步覆盖离线检查和生产构建，无需模型密钥。

| 命令 | 观察什么 |
| --- | --- |
| `npm run test:agent` | 真实请求解析、SDK 模拟流、拆分字符、来源隔离、手记排序、取消与错误 |
| `npm run eval` | 32 道德文原著章节题的 Hit@1、Hit@3、Hit@5、MRR@5 |
| `npm run eval:contract` | 角色开场、本地回答、语料命中、风险分类、视口清单 |
| `npm run eval:agent` | 七个合成场景端到端调用对话编排器，逐行输出 JSON |
| `npm run eval:agent -- --live` | 同一批样例经真实提供商运行。需进程环境中的 Anthropic 密钥，会计费 |
| `npm run test:visual` | 可选浏览器回归，四个宽度下的大厅、谈话、物件、书页、小票、手记、静坐和错误恢复 |

## 测试边界

回放的首句时间从服务端进入编排器开始，不含浏览器、网络或页面加载。测试先确保拿到了正确的材料，并验证模型引用编号的范围。对话是否自然、是否忠实于原意，仍需读过实际回答后判断。新增样例可编辑 [turns.json](../eval/turns.json)。

## 2026-12-15 本地结果

- Node 24，生产构建成功，四个桌号均生成静态路径。首屏 JavaScript 为大厅 111 kB、谈话页 120 kB。函数文件清单内有 `data/index.json`。
- 100 项 Vitest、18 项确定性检查、7 个本地场景通过。胡塞尔 2663 段，三位其他谈话者共 15 篇自撰札记。
- 胡塞尔中文查询扩展后，Hit@1 为 31%，Hit@3 为 59%，Hit@5 为 75%，MRR@5 为 0.47。
- 使用 ego-lite 查看 1440、1024、390、375 像素宽度，走查选座、换题、照片取色、物件、书页、手记保存与删除、跨会话回忆、单轮排除、静坐、小票、深色刷新、断网恢复和停止回复。
- SDK 测试使用合成的 Claude 工具流。真实 Claude、Voyage 混合检索、跨实例共享限流未在本次评测中跑通。可选的独立浏览器脚本已更新选择器，本次走查使用 ego-lite。

## 可选的独立截图

依赖现有 Playwright 与 Chromium，可通过 `PLAYWRIGHT_MODULE` 与 `BROWSER_PATH` 指向安装位置。先启动无密钥的本地服务 `npm run start -- --port 3011`。另一个终端运行 `npm run test:visual`。性能脚本默认用 3020，设置 `PERFORMANCE_BASE_URL` 可复用同一服务。截图与性能结果均不入库。
