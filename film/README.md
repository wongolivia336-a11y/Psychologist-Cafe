# 午休还剩十二分钟 / Twelve Minutes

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
