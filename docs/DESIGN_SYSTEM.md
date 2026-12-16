# 在场的视觉与交互

五个席位各有一幅正面和一幅侧面丝印肖像。主位直视读者，左右席朝桌心。席位切换时，唱片刻度和姓名随圆桌转动，双色套印圆环在新主位后方展开。首页以波伏瓦为主位。点击姓名可选任意一席或「全部视角」。桌上的开场白是编辑写的提问，仅在首次发送时提供给模型作语境。检索始终使用用户自己的话。

- [圆桌组件](../src/components/RoundTable.tsx) 在同一条椭圆上画出桌沿、唱纹、刻度和席位标记。桌上的花、书、咖啡和输入栏都固定在读者一侧。移动端只给主位保留完整的肖像。
- [交互](../src/components/useTurntable.ts) 采集最近 95 毫秒的指针位移，触控板使用系统传入的横向滚动量。松开指针后，[运动函数](../src/lib/turntable.ts) 先按指数衰减速度，再按临界阻尼收拢到整数席位，位置和速度在两段交界处连续。再次按下可接管当前位置。减少动态时直接停靠。
- 对话开始后由正文接过大部分高度，读者上滑时暂停自动追随。中文标题使用本地 Noto Serif SC，正文使用系统字体。主题、对比度和动态偏好在 [appearance.ts](../src/lib/appearance.ts) 中维护。
- 语音听写使用浏览器的 SpeechRecognition。实时文本追加在原稿后，取消恢复原稿，结束听写后仍需手动发送。无此接口时可继续打字。
- 美术素材由 ImageGen 按定稿分层生成，压缩为 WebP 存在 [cafe](../public/assets/cafe)。肖像是印刷风格的创作，人物、对话和巴黎街景的组合属于虚构场景。

## 从桌面到通话

点单纸右端的声纹键开启通话，草稿有字时，声音入口移到发送键旁。通话页下拉、按 Esc 或点键盘都能回到桌面，点收起后的声纹可以重新展开。语音和键盘共用一条对话、一套检索和手记设置。通话和桌面共用文字记录，右侧的薄荷色气泡是读者说的话，左侧的纸色气泡是回复。临时转写在同一个位置更新，提交后进入正式记录。通话页可向上翻看本次通话，正在朗读的短句有粉色划线。交互参考了 [ChatGPT 的语音与文字切换](https://help.openai.com/en/articles/20001274-chatgpt-voice) 和 [LiveKit 的轮次设计](https://docs.livekit.io/agents/logic/turns/)。

- [收音](../src/lib/voice/receiver.ts) 只在点通话后申请麦克风。本机优先用 Vosk，其他站点优先用浏览器识别。浏览器的识别服务可能会联网。Vosk 在浏览器 Worker 内识别普通话，独立的 AudioWorklet 每次传递 2048 个单声道采样。应用的聊天接口只接收文字及对话上下文，不上传录音。
- [轮次](../src/lib/voice/turn.ts) 把临时字幕替换为最终结果，留出 520 毫秒接续下一小段，合并后发送。发出时暂停收音。可以点「说完了」提交临时字幕。播完后等 280 毫秒再收音。可点打断，挂断会释放麦克风并取消播报。
- [朗读](../src/lib/voice/reader.ts) 在首个合适的停顿起声，边播边准备下一句。点「＋」试听和选择[七条声线](../src/lib/voice/voices.ts)，每个席位在本机单独记住选择。接通问候使用静态音频，动态内容通过本机合成服务生成。Web Audio 不可用或合成失败时尝试设备朗读。两条路径都失败时保留字幕和重播入口。
- [网点](../src/components/InkTide.tsx) 以输入振幅控制整体高度，再按频段调整局部密度和形状。静默时仅保留一层缓慢起伏的底纹，本机语音播放时切换到粉色，跟随输出声波变化。开启减少动态后停止漂移。
- [语音会话](../src/components/useVoiceCall.ts) 独立于视图生命周期。关闭页面会结束通话。在浏览器挂起网页、锁屏或系统中断音频时，持续收音取决于设备与浏览器。

## 编辑参考

札记由项目自行撰写。相关词条包括 Stanford Encyclopedia of Philosophy 的 [Simone de Beauvoir](https://plato.stanford.edu/entries/beauvoir/)、[Edmund Husserl](https://plato.stanford.edu/entries/husserl/)、[Jacques Lacan](https://plato.stanford.edu/entries/lacan/) 和 [Maurice Merleau-Ponty](https://plato.stanford.edu/entries/merleau-ponty/)。
