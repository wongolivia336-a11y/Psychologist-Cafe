# 午休还剩十二分钟 / Twelve Minutes

## 实机版 · 同一个问题，换三个人聊

40 秒竖屏，沿用花园、英文旁白和片尾。选好第一位对谈者后，拨动两次桌沿，把同一个问题带到另外两个席位。最后从齐泽克的回复打开 Sources，经过 The injunction to enjoy 札记和 Further reading 下的导读，点击 View edition，看到[文章页面](https://www.lacan.com/zizek-youmay.htm)的刊名、标题、日期和署名。

录制使用本机网页和独立的 Edge 配置目录。先在本机 `/api/chat` 对同一个英文问题做多次测试，选用三条完整的 Qwen3 4B Instruct 2507 回答。[回放数据](takes.json)只保留问题、实际回答和原有的资料信息。录制时仅拦截本页的对话请求，核对席位和输入后回放。网页处理拖动、换席、消息排版、资料面板和外链。剪辑缩短了等待和重复输入，增加手势、字幕与局部放大。旁白是体验者的转述。网页的实际生成能力取决于所接的模型。

按下方说明安装依赖并启动本地网站和语音服务。默认地址是 `http://127.0.0.1:3237`，可设置 `CAFE_URL` 和 `CHROME_BIN`。从仓库根目录运行以下命令。录制最后一步需要访问文章页面。

```sh
node film/capture.mjs --edition
node film/roundtable.mjs --proof
node film/roundtable.mjs
```

在 `.audit/round` 核对两张拼图。字号、换行或原文网页变化会影响划线和放大位置。影片、两张封面和字幕输出到 `.audit/round/exports`。X-EN 为英文字幕，XHS-ZH 为中文字幕。改过旁白后先移走对应的编号 WAV。混音与原版共用合成乐器，旧版片尾取自下方的 34 秒成片。

## 概念版 · 午休还剩十二分钟

[播放 34 秒竖屏版](../docs/Twelve-Minutes.mp4) · [中文字幕](Twelve-Minutes.zh.srt) · [英文字幕](Twelve-Minutes.en.srt) · [五个席位的对话设计](../docs/VOICES.md)

在一段午休里，叙述者把打开工作群的动作带到圆桌。转到梅洛-庞蒂，她注意到手指的习惯。再转到波伏瓦，问题变成谁能决定午休何时开始。最后在齐泽克这一席，她翻到 [You May!](https://www.lacan.com/zizek-youmay.htm)，读到连享受都可能变成一项要求。

这是一支概念动画。双语问句是给叙述者写的台词。影片用花园、咖啡杯、书票和名字来表现圆桌。画面与网页共用 [转盘的物理计算](../src/lib/turntable.ts) 和露台插画。片中的文字排版和阅读卡片专为竖屏制作。点阵读取英语旁白波形，音乐由 [score.mjs](score.mjs) 合成。旁白用 Kokoro 预设声线。

## 在本地渲染

使用 Node 22.13 或更新版本、uv 和带有 libx264 的 FFmpeg。字体按 Windows 环境校对，使用 Georgia、Bodoni MT、华文中宋、宋体与微软雅黑。换字体后先检查拼图。下列命令都从仓库根目录运行。

```sh
npm ci
npm install --prefix film
npm run voice
```

在第二个终端运行以下命令。语音端口默认为 18338，可用 `CAFE_TTS_PORT` 更改。渲染器可通过 `FFMPEG_BIN` 指定 FFmpeg 的路径。

```sh
node --import tsx film/render.mjs --proof
node --import tsx film/render.mjs
ffmpeg -i .audit/twelve/Twelve-Minutes.mp4 -vf scale=810:1440:flags=lanczos -c:v libx264 -preset medium -crf 20 -maxrate 4500k -bufsize 9000k -pix_fmt yuv420p -movflags +faststart -c:a copy docs/Twelve-Minutes.mp4
```

第一步输出 `.audit/twelve/proof.png` 和 `poster.png`。第二步输出 1080 × 1920、30 帧每秒的母版。第三步压制 810 × 1440 的分享版。旁白按行号缓存在同一目录的 `0.wav` 至 `8.wav`。改台词后移走相应缓存再渲染。
