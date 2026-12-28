# 在场 · DeepSeek 私测

2026-12-28 在本地对比 Qwen3 4B Instruct 2507、DeepSeek Flash 和 DeepSeek V4 Pro。只用 `scripts/free-cases.ts` 的 15 组虚构故事，14 组中文、1 组英文。每个故事分别与五个席位各聊三轮。各模型接自己的上一轮回答，经过应用的 `runTurn`、本地检索与历史签名。DeepSeek 使用非思考模式和流式输出。没有把其他模型的答案传给 DeepSeek。

## 这次跑出来的结果

| 路径 | 真实回复 | 第三轮提到新增细节 | 首轮遮名辨认 | 全轮中位耗时 | P95 | API 用量折算 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Qwen3 4B 本地 | 225 | 54/75 | 73/75 | 1203 ms | 7314 ms | 无接口费 |
| deepseek-flash | 225 | 65/75 | 75/75 | 1037 ms | 1711 ms | ¥0.11327 |
| deepseek-v4-pro 仅抽样 | 45 | 10/15 | 15/15 | 2618 ms | 4105 ms | ¥0.08571 |

Pro 只跑第 1、11、14 组三道题，分别更正推饭盆的主体、补充截图被裁掉的信息、纠正学手语的时间。对应的 45 轮 Flash 约 ¥0.02326，Pro 约贵 3.68 倍。两者首段可见文字的中位等待为 762 和 1700 ms。三者的第三轮细节提及分别为 10、13、10 次，遮名辨认均为 15/15。单次小样本，推荐先用 Flash 私测。并发数和本机负载会影响耗时。

- 细节指标只检查第三轮是否含第二轮新增信息的标志词。评分规则只在离线脚本里使用。意译可能漏计，事实错误也可能命中。例如五席 Flash 都提到三周，其中一席又凭空多出三周半。这里评估短对话内信息沿用，未覆盖跨会话记忆、换座、引用准确率或语音效果。
- 辨认时隐藏首答中的角色名、席位顺序、模型和出处，每组五个名字各用一次。由熟悉提示词的同一个 AI 评阅，允许排除法，容易高估普通用户的辨认率。该项只反映可辨识性。中文样本里 Flash 有 58/210 条说到“动机”，4B 为 20/210。值得另做消融实验，检查共同提示词对角色口吻的影响。
- 按 [DeepSeek 官方定价](https://api-docs.deepseek.com/zh-cn/quick_start/pricing/) 和每个响应的 usage 折算。本次全部在空闲时段，命中输入、未命中输入、输出分别为 Flash 21888 / 64827 / 12001，Pro 2560 / 13073 / 1963 tokens。合计约 ¥0.199，全部按高峰折算约 ¥0.398。价格可能变化，请以账单为准。

## 在本地复测

先启动本地 llama.cpp，设置 `CAFE_LLAMA_PORT` 并清空 `CAFE_BACKEND`。以下第一条命令会覆盖指定基线文件。第二条需要单独向进程注入 `DEEPSEEK_API_KEY`，会产生真实费用。第三条只读已有结果。

```sh
node --import tsx scripts/eval-free.ts .audit/baseline.jsonl
node --import tsx scripts/eval-deepseek.ts --live --budget=2 --id=trial --pro
node --import tsx scripts/score-deepseek.ts .audit/baseline.jsonl .audit/trial --pro
```

去掉后两条的 `--pro` 即只测 Flash。无 `--live` 时仅把本地基线回放给估算器，需要 `--baseline=.audit/baseline.jsonl` 和 [官方分词器](https://api-docs.deepseek.com/zh-cn/quick_start/token_usage/) 的 tokenizer.json、tokenizer_config.json，文件放在 .audit 下并加上 deepseek_ 前缀。

一次实验按 ID 记账，上限最多 2 元。发出请求之前按 UTF-8 字节数加余量、最大输出和未命中高峰价预留。收到用量后仍按高峰价占用预算，未返回用量的请求保持预留。异常中断先看对应的 charges.jsonl，确认进程已退出再处理残留锁。同一实验禁止重发已预留或结算的请求。新 ID 有自己的预算，这个限制不覆盖其他程序或整个平台账户。

## 正式站的公开 Flash 模式

生产环境指定 `CAFE_BACKEND=deepseek-flash`，将新建的 `DEEPSEEK_API_KEY` 仅存入 Vercel Production 的 Secret。需要 `CAFE_RECEIPT_SECRET` 和项目连接的私有 Vercel Blob。重新部署后生效。没有密钥的部署继续使用 embedded。撤销密钥后可把后端改回 embedded 并重新部署。

公开模式只调用 Flash。所有实例在同一份私有计数文件上按 ETag 条件写入，写入成功才调用模型。每天北京时间零点重置。每个签名浏览器标识 10 次，同一网络地址 18 次，滚动一分钟每个地址 5 次，全站 50 次。没有账号，浏览器标识无法保证每个自然人只有一个额度。计数器只存当天的带密钥摘要、额度和限速时间，下一天有请求时覆盖旧计数。

按请求体字节数加 512 的余量、最多输出 384 tokens、全部高峰且输入未命中缓存，累计预留每天最多 1 元。该数是应用层保守估算，价格变动时需复核，不能限制该密钥在其他应用的开销。失败或中断不自动重试、不退回预留。历史事实核对和原文回查等本地路径不扣次数。计数存储不可用时暂停新调用。

## 可选个人额度

正式站的外观菜单内可选择自己的 DeepSeek 密钥。此功能默认关闭，输入值仅在页面内存保存。切换页面或刷新后清除，不写入对话、手记或浏览器存储。启用后每次发言由 HTTPS 请求头携带密钥，经过站点服务端转交 DeepSeek 官方接口，只能用 Flash。个人请求使用独立的基础限流，不占用咖啡馆的模型额度。密钥无效或余额不足时不切换到站点付费账户。建议使用可单独撤销的专用密钥。

## 私有 HTTP 接口

评测不需要开启网站的付费后端。私有模式只有在显式设置 `CAFE_BACKEND=deepseek` 和服务端 `DEEPSEEK_API_KEY` 后才会选用它。默认 Flash，服务端可用 `CAFE_DEEPSEEK_MODEL=deepseek-v4-pro` 选 Pro。每条最多输出 384 tokens，失败不自动重试付费请求。

此模式的 /api/chat 仅供受信任的服务端使用。需独立随机令牌 `CAFE_DEEPSEEK_ACCESS_TOKEN`，至少 32 字符，通过 Authorization Bearer 传递。令牌与上游密钥都不能发送到公开浏览器。现有网页没有该令牌，匿名请求会收到 403。每 IP 每 10 分钟最多 6 次，每个 UTC 日全站最多 50 次。生产环境要求共享 Upstash 计数器，缺失、超限或计数失败时拒绝请求。本地开发的进程内计数器随重启清空。次数限制与实验金额预算各自独立。勿提交密钥、环境文件或 .audit 原始记录。
