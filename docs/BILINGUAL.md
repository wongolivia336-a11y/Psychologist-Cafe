# 双语圆桌实测

2026-12-16，本机 llama.cpp，关闭推理输出，单席保留 6144 个上下文 token。两次回放都使用同一份 [脚本](../scripts/eval-salon.ts)、相同的中英文输入、相同的检索器和同一组测试手记。输入由开发者编写，不含真实访客数据。回复逐轮生成，历史携带实际回复和签名，后续提示没有预填标准答案。这里的自由输入指手写自然语言场景，每次复跑使用相同问题，方便对照。

- [Qwen3 4B Instruct 2507 的对话原文](salon-4b.md)
- [Qwen3 1.7B 的对话原文](salon-1b.md)

## 怎样读

每人先听同一件事。周日躺到下午四点，给同事回信却说自己在忙。然后用英语换到各自的新场景，要求另举一例，最后追问出处。每人四轮。再单独用四轮检查手记、改口和席位隔离。

每份回放共 24 轮。16 轮由模型生成，5 轮直接查阅书目，3 轮查记忆。记录中的星号表示回答标记的引用，其余材料是候选。出处指与概念对应的阅读位置，生活中的例子由编辑和模型提供。没有把个人故事归给作者。检索采用本地词项、场景线索和 BGE 概念索引，胡塞尔德文检索使用扩展词和 BM25。本次没有调用 Jev、Voyage 或 Claude。

| 席位 | 追问中的场景 | 期待找回的阅读位置 |
| --- | --- | --- |
| 波伏瓦 | 会议中唯一的女性被要求代表所有女性 | [《第二性》第一卷导言](https://www.marxists.org/reference/subject/ethics/de-beauvoir/2nd-sex/introduction.htm) |
| 胡塞尔 | 全班犯相同的错误会让推理变得有效吗 | 《逻辑研究》第一卷 Prolegomena |
| 拉康 | 照片里的自己显得格外完整 | [《镜像阶段》关于认同的段落](https://english.hku.hk/staff/kjohnson/PDF/LacanMirrorStageECRITS.pdf) |
| 梅洛-庞蒂 | 挪了水壶，手还去旧位置 | [《知觉现象学》第一部第三章](https://voidnetwork.gr/wp-content/uploads/2016/09/Phenomenology-of-Perception-by-Maurice-Merleau-Ponty.pdf) |
| 齐泽克 | 周末没玩够也会内疚 | [《你可以！》关于享受命令的段落](https://www.lacan.com/zizek-youmay.htm) |

## 如何理解结果

同一套检查中，4B 通过 24 轮，1.7B 通过 23 轮。1.7B 在水壶那轮选对资料，却原样重复了提问。这个差异和人工阅读中的连贯性是本机预览选用 4B 的原因。该选择仅影响本地启动配置。

4B 的五个英文场景都把相应概念排在首位，五次追问例子都保留了对应概念，五次追问阅读位置都指向预期作品。中文手记里的周四晚班能用英文查到。当事人改口说换到周二，模型随即答周二，下一轮查询引用最新发言。换到拉康席位后没有带出波伏瓦席位的手记。旧手记保留原文，用户可在手记里自行改动。

程序只检查指定的路由、语言、首条概念、出处和记忆事实。五人的语气需要单独阅读。拉康抓住了“没欠”里的债，齐泽克把休息说成要交绩效。梅洛-庞蒂在水壶这个例子里把动作和观察的先后说清了，谈沙发时也添了原问题没给出的动作。胡塞尔的第一轮有些生硬。小样本的命中结果不能代表开放域准确率。

## 复跑

4B 使用 [Unsloth 的 Qwen3 4B Instruct 2507 GGUF](https://huggingface.co/unsloth/Qwen3-4B-Instruct-2507-GGUF) 的 Q4_K_M 文件。模型的 SHA-256 为 `3605803b982cb64aead44f6c1b2ae36e3acdb41d8e46c8a94c6533bc4c67e597`。仓库不包含模型权重。

先启动 llama.cpp 的本地接口，再在 PowerShell 中执行下面的命令。改动端口和标签可以换另一台模型。标签用于记录模型名称，不会选择模型。回放包含模型采样，原文及结果可能变化。

```powershell
$env:CAFE_LLAMA_PORT = "18339"
$env:CAFE_RANKER = "local"
$env:CAFE_EVAL_LABEL = "Qwen3 4B Instruct 2507 Q4_K_M"
npm run eval:salon -- .audit/replay.md
```
