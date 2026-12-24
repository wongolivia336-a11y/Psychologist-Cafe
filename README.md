# 在场 · Philosopher’s Café

在巴黎左岸的花园露台，拨动圆桌，选一位对谈者。可以接着桌上的问题聊，也可以写下任何念头。

![在场的巴黎花园圆桌](docs/terrace.webp)

[《午休还剩十二分钟》双语动画 · 34 秒](docs/Twelve-Minutes.mp4) · [五位对谈者如何提出异议](docs/VOICES.md) · [听得出是谁吗？](docs/BLIND.md) · [影片制作](film/README.md)

[《两杯咖啡》英文配音演示 · 27 秒](docs/Deux-Cafes.mp4) · [线上咖啡馆](https://psychologist-cafe.vercel.app/) · [项目架构](docs/ARCHITECTURE.md) · [评测方法](docs/VERIFICATION.md) · [设计与插画](docs/DESIGN_SYSTEM.md)

首次入席面对波伏瓦。拖动桌沿、横滑触控板、按左右方向键或点击席位都能换人。点姓名可直接切换到「全部视角」。点声纹键开始语音通话，停顿后自动发送。下拉可一边打字一边通话，点小声纹回到通话页。只想听写到草稿时，从加号菜单选择「听写」。随机问题来自知识库，可编辑、换题或撤回，按 Enter 或点箭头发送。知识库中有 30 条中英双语概念札记和 2,663 段可检索的胡塞尔德文原著。另四位作者的 13 部书、研讨班或文章提供 21 处双语章节导读，13 处附有可核对的英文短引。每条札记配一个问题、一段解释和两个例子。正文下方的书本按钮展示来源，书签保存手记，小票可以生成图片。

| 视角 | 谈话的线索 | 资料 |
| --- | --- | --- |
| 波伏瓦 | 从现实处境出发，谈日常生活中的选择 | 自由、他者、成为女人、邀请与老年的中文札记 |
| 胡塞尔 | 先把判断放进括号，仔细看眼前的事物 | 9 条概念札记与《逻辑研究》两卷德文 OCR |
| 拉康 | 听一句话里的停顿和重复 | 镜像、欲望与语言的中文札记 |
| 齐泽克 | 从商品、电影和玩笑里找出矛盾 | 享受的命令、犬儒与幻想等中文札记 |
| 梅洛-庞蒂 | 从动作、质感与习惯谈起 | 身体图式、生活空间与触觉等中文札记 |

## 自由对话和查证

接入内置 Qwen3、Vercel AI Gateway、llama.cpp 或 Claude 后，五个席位共用一个生成模型。每一席都有独立的[思考方式和表达习惯](src/lib/ai/style.ts)。对话允许检索结果为空，索引故障也能继续生成。普通对话和电话偏短，比较或要求深入讨论时可以展开。未配置模型时，服务只提供本地资料和记录查询。

讲一件小事，然后问「这在哲学里叫什么？」或 “What’s the concept behind that?”，可以从自己的经历学一个概念。问「换个问法呢？」试试改变问题本身。追问「哪本书？」可以对照刚才用过的资料。

换座后问「那你呢？」或 “What would Merleau-Ponty say?”，浏览器会带入刚才的用户发言。换话题时清掉这段临时上下文。手记和其他席位的回答不随换座传递。遇到明确纠正时，模型重新读用户的叙述，避开先前回答里的推测。

追问「这句是原话吗？」会查上一轮带签名的资料编号，区分回答使用的编辑札记、章节导读、原著段落和延伸阅读。模型未标出处的解读不会被补成作者原话。签名校验的是席位、回复文本和资料编号，不能证明模型对文本的解释正确。本机服务重启后，旧签名可能失效。要看原文，请在原回答的资料面板里打开版本链接。

本机运行 `npm run eval:voices -- .audit/voices.md` 可重放[五席对话](scripts/eval-voices.ts)。脚本读取 `CAFE_LLAMA_PORT`，固定本地检索。场景包括没有检索命中的自由输入、追问原话、英文纠正、换座和双作者溯源。自动检查只覆盖可观测行为，风格和解读质量需要阅读回复原文。

## 中英切换

导航里的 EN 和中文切换开场、随机问题、检索结果、下一轮回答和语音。英文首页 `/en` 可直接分享，中文可用 `/?lang=zh`，指定席位可用 `/table/lacan?lang=en`。切换保留当前席位、草稿和对话原文。通话在接通时选定识别语言，结束后可切换。

点击知识库的「原著」或 Works 可以按作者、书名和概念检索。[阅读位置和版本链接](src/lib/works.ts) 独立于[英文札记](src/lib/english-notes.ts)。短引按英文版本逐字展示，中文和英文导读均为编辑撰写。出版年份用于定位作品，研讨班按讲授时期标示。德文全文检索仍使用两卷《逻辑研究》的 OCR，章节编号由扫描文本推断。

## 开发

已准备好本机模型和私人声线的 Windows 演示机可以直接双击 [Start-Cafe.cmd](Start-Cafe.cmd)。它会检查真实问答与五个中文开场音，再打开本机页面。用 [Stop-Cafe.cmd](Stop-Cafe.cmd) 退出。其他电脑请先看[离线演示配置](docs/DEMO.md)。

`npm run speech` 校验并打包 [Vosk 中英文模型](https://alphacephei.com/vosk/models)（vosk-model-small-cn-0.22 和 vosk-model-small-en-us-0.15），首次构建需要联网。Windows 使用系统 tar，Linux 需要 unzip 和 tar。`npm run build` 会自动尝试准备模型，下载失败时仍可使用支持语音识别的浏览器。部署时需 HTTPS 或本机回环地址才可录音。

建议使用 Node.js 22.13 或更新版本。请在支持标准文件链接语义的本地卷上运行 Next.js 构建。

```bash
npm ci
npm run encoder
npm run speech
npm run dev
```

打开 [localhost:3000](http://localhost:3000)。仓库已包含语料。没有密钥时，服务器检索已有札记和原文，标注「本地知识库」。连续输入两次「举个例子」可以读到不同场景。首次运行 `npm run encoder` 会下载并校验约 24 MB 的 [BGE 中文编码器](https://huggingface.co/Xenova/bge-small-zh-v1.5)。离线开发可以用 `npm run index`，没有模型文件时保留主题与词项检索。

### 本机语音通话

《两杯咖啡》使用项目原画、界面元素和预先编排的双语字幕。英文对白由 [Kokoro](https://k2-fsa.github.io/sherpa/onnx/tts/all/Chinese-English/kokoro-multi-lang-v1_0.html) 的 Michael 和 Heart 配音。网页通话默认使用普通话。

装好 [uv](https://docs.astral.sh/uv/) 后，用 `npm run cafe` 一起启动网页和本机双语语音，打开 [127.0.0.1:3237](http://127.0.0.1:3237/)。首次启动会下载并校验 [VITS](https://k2-fsa.github.io/sherpa/onnx/tts/pretrained_models/vits.html) 和 [Kokoro](https://k2-fsa.github.io/sherpa/onnx/tts/all/Chinese-English/kokoro-multi-lang-v1_1.html) 模型，缓存在 `data/tts`。想单独启动合成服务时运行 `npm run voice`，并给 Next.js 设置 `CAFE_TTS_PORT=18338`。

点「＋」里的「试听声线」为每个席位选声音，试听无需麦克风。点「语音聊」接通后可以直接开口。对方会按自然停顿分段朗读，播放期间也在听。直接说话会先降低播放音量，识别到新内容后停播并接下一轮。也可以点「打断」或「静音」。在通话期间键入的文字也会收到语音回复。挂断后可点消息下方的喇叭重听。

本机演示和已配置的线上站点提供五款原创中文声线。七种旧中文声线和三种英文声线仍可在本机语音服务中使用。线上未配置的声线、服务忙碌或额度不足时用设备朗读。详见[部署与语音测试](docs/DEMO.md)。

### 用本机模型生成对话

安装 [llama.cpp](https://github.com/ggml-org/llama.cpp) 并准备 GGUF 权重。实测使用 [Qwen3 1.7B Q4_K_M](https://huggingface.co/bartowski/Qwen_Qwen3-1.7B-GGUF)。用实际的本地路径替换文件名。

```sh
llama-server -m Qwen_Qwen3-1.7B-Q4_K_M.gguf --host 127.0.0.1 --port 18337 -c 6144 --parallel 1 --reasoning off --no-webui
```

在 `.env.local` 中设置 `CAFE_LLAMA_PORT=18337`，再启动 Next.js。`npm run cafe` 会自动探测这个端口。也可在启动命令的环境中传入 `CAFE_LLAMA_BIN` 和 `CAFE_LLAMA_FILE` 两个绝对路径，由它启动 llama-server。`CAFE_LLAMA_DEVICE` 可指定对应的 GPU 设备。打开首页直接聊天。模型只监听这台电脑的回环地址，云端预览需单独配置 Claude。

## 服务配置

在项目根目录的 `.env.local` 或部署平台上配置服务端环境变量。构建索引和独立评测脚本从进程环境读取变量。

| 变量 | 用途 |
| --- | --- |
| `CAFE_BACKEND` | Vercel 默认只查资料。`embedded` 在函数内运行 Qwen3 0.6B，`gateway` 用项目 OIDC 调用 Qwen 3.7 Flash，`anthropic` 显式启用 Claude |
| `CAFE_RECEIPT_SECRET` | 服务端保存的随机密钥，跨实例验证上轮回答和出处的对应关系 |
| `ANTHROPIC_API_KEY` | Claude 对话及照片描述的凭证。Gateway 模式下不会调用它 |
| `CAFE_LLAMA_PORT` | 使用本机 llama.cpp，优先于 Claude 对话 |
| `CAFE_TTS_PORT` | 本机语音合成端口，默认由 `npm run cafe` 设置为 18338 |
| `CAFE_MODEL` | 覆盖模型名，Claude 默认使用 `claude-sonnet-4-6` |
| `CAFE_ENCODER` | 默认自动加载本机 BGE。设为 `off` 关闭，`required` 要求索引构建成功 |
| `TYPESAFE_API_KEY` | [TypeSafe Jev](https://docs.typesafe.ai/api/system-one) 直连，配置后自动开启 |
| `CAFE_RANKER` | `local` 固定本地排序，`jev` 开启 Jev。无直连密钥时用 [Vercel AI Gateway](https://vercel.com/docs/ai-gateway/sdks-and-apis/typesafe) 的 `AI_GATEWAY_API_KEY` 或 Vercel OIDC |
| `VOYAGE_API_KEY` | 可选。建索引和运行时都配置后使用多语言向量与 BM25 融合 |
| `UPSTASH_REDIS_REST_URL`、`UPSTASH_REDIS_REST_TOKEN` | 跨实例共享请求计数。未配置时只在当前进程计数 |

无密钥部署可在 Production 设置 `CAFE_BACKEND=embedded` 和 `CAFE_RECEIPT_SECRET`。函数首次生成时从 [Unsloth 的 Qwen3 0.6B 仓库](https://huggingface.co/unsloth/Qwen3-0.6B-GGUF/tree/50968a4468ef4233ed78cd7c3de230dd1d61a56b) 下载 Q4_K_M 权重，在临时目录校验 SHA-256。约 397 MB 的下载只发生在服务端。每个热实例复用权重，一次生成只占一个 CPU 线程，每轮使用独立上下文。模型忙、超时或没能加载时会显示本地资料。此模式不使用网关或供应商 API，仍消耗托管平台的函数资源。为控制开销，不进行后台保温。

在 Windows x64 或 Linux x64 本机使用同一模式时，另设 `CAFE_GGUF` 指向相同 GGUF 文件的绝对路径。本模式将原著或导读标为延伸阅读。追问出处时，服务器通过上轮签名恢复阅读链接，避免把即兴解读说成原话。

用网关上线前，在 [AI Gateway Budgets](https://vercel.com/docs/ai-gateway/observability-and-spend/budgets) 为当前项目设置累计预算，选择不重置。在正式环境设置 `CAFE_BACKEND=gateway` 和随机生成的 `CAFE_RECEIPT_SECRET`，重新部署。网关每次最多输出 384 tokens。超限或不可用时回到本地资料，已经开始的回复中断时不会拼接模板。查阅署名出处无需生成。`CAFE_RL_CHAT` 和 `CAFE_DAILY_CHAT` 用于削减突发请求，跨实例共享限流需要 Upstash。

上线后可用 `node --use-env-proxy --import tsx scripts/verify-live.ts https://psychologist-cafe.vercel.app` 复测影片问题。它会按三席分别发送同一句话，再带签名追问出处。会消耗三次生成请求。任一席回退或无法追溯到相应作品，命令就会失败。

`npm run build` 检查编码器后生成 `data/index.json` 再构建 Next.js。Vercel 上的对话和原著查询函数均打包索引。在线对话额度用尽后转为本地检索。默认付费对话限额为每 IP 每十分钟 30 次、全站每天 400 次，识图分别为 10 次与 80 次。单实例计数会随重启重置，覆盖选项见 [.env.example](.env.example)。

## 手记

页面刷新时从当前标签页的 sessionStorage 恢复草稿和最近 15 轮普通对话。发送中刷新会把未完成的问题还原到输入框。「新对话」清空当前入口的临时记录。直接输入「记住，我的猫叫松饼」会写入手记，在「我的手记」里可以查看、编辑或删除。手记单独存在此浏览器的 localStorage 中，按视角隔离，每轮最多带入两条，发送前可以移除。照片和物件不会自动保存。数据说明在「外观」底部。

英文可输入 “Remember, I work at the bookstore on Thursdays.” 记下原话。检索使用词语、常见双语名词和场景线索，支持跨语言回忆一部分具体细节。当前会话的明确纠正优先于旧手记，编辑或删除原手记仍由本人操作。

## 检索质量与回放

[双语多轮实测](docs/BILINGUAL.md) 使用同一道中文生活问题和五个不同的英文场景，逐席追问举例与出处。设置 `CAFE_LLAMA_PORT` 指向本机 llama.cpp，设置 `CAFE_RANKER=local`，运行 `npm run eval:salon -- .audit/salon.md` 可重跑。每席保留实际回答、签名和历史。脚本使用合成的测试手记，分别标出模型生成、直接查出处与手记读取。

`npm run check` 一次运行索引生成、类型检查、Vitest、规则测试、检索评测和多角色回放。`npm run build` 单独验证生产包。

32 条胡塞尔黄金提问中，中文查询扩展配合 BM25 的 Hit@5 为 75%，MRR@5 为 0.49。该基准度量前五条候选中的章节命中。实际对话至多送入三个不同章节。[条目测试](src/lib/library.test.ts) 检查全部随机题和例子能否对应同一条目。[固定场景](eval/turns.json) 覆盖跨视角查询和手记回忆。

运行 `npm run eval:compare` 读取旧分支的结果，比较 74 道选材题和 9 条记忆测试。使用真实服务时，`npm run eval:dialogue` 会向本地聊天接口发送七轮固定输入。Jev 配对测试使用 `npm run eval:compare -- --jev`，会调用付费排序服务。脚本从进程环境读取配置，具体方法见[评测记录](docs/VERIFICATION.md)。

`npm run eval:agent` 默认离线，输出首句耗时、候选、引用编号和回忆数量。显式设置测试密钥并运行 `npm run eval:agent -- --live` 才会向模型发送固定样例并产生费用。
