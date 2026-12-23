# 中文语音演示

在配置好的演示机上双击 `Start-Cafe.cmd`。窗口显示模型和五款声线全部通过后会打开 [本机咖啡馆](http://127.0.0.1:3237/?lang=zh)。同一台电脑再次运行会复查现有服务。退出浏览器后仍可回来，关机或重启后需重新启动。演示完双击 `Stop-Cafe.cmd` 释放显存和内存。

输入栏的「＋」里选「试听声线」，点击试听并记住当前席位的选择。「更多声线」保留旧选项。通话中也能换声线。五位的默认音色依次是波伏瓦的左岸、胡塞尔的橡木、拉康的墨黑、梅洛-庞蒂的雨后和齐泽克的浓缩。它们是原创配音。英文使用原来的 Kokoro 语音。

## 在另一台机器准备模型

1. 按 README 安装 Node 依赖，准备索引和 Vosk 文件。安装 uv。先运行 `npm run voice` 下载并缓存 VITS 和 Kokoro，完成后退出。
2. 在项目同级目录 `cafe-models` 放置 `llama-vulkan/llama-server.exe` 及其依赖和 `qwen3-4b-instruct-2507-q4.gguf`。演示机用 Vulkan1，可用 `CAFE_LLAMA_DEVICE` 改设备。也可用 `CAFE_LLAMA_BIN` 和 `CAFE_LLAMA_FILE` 指定自己的路径。自选程序默认使用 CPU。演示机的 CPU 备用程序位于 `llama-cpu/llama-server.exe`。
3. 在被 Git 忽略的 `data/tts/cast/` 放入五个原创或已获授权的短参考音。按 [声线表](../src/lib/voice/cast.json) 的键命名为 `camille.wav`、`edmund.wav`、`jacques.wav`、`maurice.wav` 和 `slav.wav`。格式为 24 或 48 kHz、16 位 PCM，单声道或双声道。另建 UTF-8 的 `references.json`，为每个键写入精确转录，例如 `"camille": {"text": "今天想到什么了？", "start": 0.2, "end": 3.1}`。可省略以秒为单位的起止位置，最长取 12 秒。参考音、转录和模型都不随仓库发布。
4. 联网准备时在 PowerShell 运行 `$env:NEXT_PUBLIC_CAFE_CAST="1"` 后运行 `npm run voice`。首次会下载并校验 [ZipVoice Distill 与 Vocos](https://k2-fsa.github.io/sherpa/onnx/tts/zipvoice.html)。看到 ready 后退出，另开窗口运行 `npm run demo:build`。普通网站构建请保留该变量为空。
5. 运行 `npm run demo`。预检经网页 API 发出一个固定的演示问题，确认收到 llama.cpp 实时回复，并检查五个开场音的 WAV 文件头、长度和非静音数据。演示前另点一次「语音聊」，允许麦克风并说一句现场问题，检查浏览器输入与扬声器。

## 排查

`npm run demo:check` 复测，`node scripts/demo.mjs status` 查看各服务的状态，`npm run demo:stop` 停机。程序只监听本机。网页使用 3237，语音使用 18338，模型使用 18421。端口占用时先关闭旧预览，启动器不会接管已有的服务。启动与退出记录在 `.audit/demo.log`。守护进程会重启异常退出的服务，已开始播放或流式传输的内容不会自动重发。对话音频不写入文件，只有五段固定开场音保留在进程内存中。
