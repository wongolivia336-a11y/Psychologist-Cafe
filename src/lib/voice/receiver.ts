import type { Model, KaldiRecognizer } from "vosk-browser";

interface Recognition {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: (e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void;
  onend: () => void;
  onerror: (event: { error: string }) => void;
  start(track: MediaStreamTrack): void;
  abort(): void;
}
type Engine = new () => Recognition;

type Events = {
  words: (part: string, final: boolean) => void;
  ready: (analyser: AnalyserNode) => void;
  loading: () => void;
  error: (message: string) => void;
};

// A single live track for the meter and recognizer. Retire the recognizer for
// each reply so even late events from the previous turn cannot be transcribed.
export function createReceiver(events: Events, en = false) {
  const join = (s: string) => en ? s.trim() : s.replace(/\s+/g, "");
  const browser = window as Window & { SpeechRecognition?: Engine; webkitSpeechRecognition?: Engine };
  const Native = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
  let track: MediaStreamTrack | undefined;
  let audio: AudioContext | undefined;
  let meter: AnalyserNode;
  let node: AudioWorkletNode | undefined;
  let model: Model | undefined;
  let local: KaldiRecognizer | undefined;
  let native: Recognition | undefined;
  let nativeTried = false, localTried = false, closed = false, enabled = false;
  let restart = 0, timeout = 0;
  const abort = new AbortController();

  function pause() {
    enabled = false;
    window.clearTimeout(restart);
    if (track) track.enabled = false;
    const old = native;
    native = undefined;
    old?.abort();
    local?.remove();
    local = undefined;
  }

  function listen() {
    if (closed || !track || enabled) return;
    enabled = track.enabled = true;
    if (model?.ready && node && audio) {
      const recognizer = local = new model.KaldiRecognizer(audio.sampleRate);
      recognizer.on("partialresult", m => {
        if (local === recognizer && m.event === "partialresult") events.words(join(m.result.partial), false);
      });
      recognizer.on("result", m => {
        if (local === recognizer && m.event === "result") events.words(join(m.result.text), true);
      });
      recognizer.on("error", () => { if (local === recognizer) unavailable(); });
    } else startNative();
  }

  function unavailable() {
    if (closed) return;
    pause();
    if (!localTried) void startLocal();
    else if (!nativeTried && Native) {
      model?.terminate();
      model = undefined;
      events.ready(meter);
    } else events.error((en ? "Speech unavailable. Try reconnecting." : "暂时听不清，重新连接试试。"));
  }

  function startNative() {
    if (closed || !enabled) return;
    if (!Native || !track) return unavailable();
    nativeTried = true;
    try {
      const recognizer = native = new Native();
      recognizer.interimResults = recognizer.continuous = true;
      recognizer.lang = en ? "en-US" : "zh-CN";
      recognizer.onresult = event => {
        if (native !== recognizer) return;
        let partial = "";
        for (const result of Array.from(event.results).slice(event.resultIndex)) {
          if (result.isFinal) events.words(result[0].transcript, true);
          else partial += result[0].transcript;
        }
        if (partial) events.words(partial, false);
      };
      recognizer.onerror = e => {
        if (native !== recognizer || e.error === "no-speech") return;
        unavailable();
      };
      recognizer.onend = () => {
        if (native !== recognizer) return;
        native = undefined;
        restart = window.setTimeout(startNative, 180);
      };
      recognizer.start(track);
    } catch { unavailable(); }
  }

  async function startLocal() {
    if (closed || !audio) return;
    localTried = true;
    events.loading();
    try {
      const url = new URL(en ? "/voice-en-0.15.tar.gz" : "/voice-cn-0.22.tar.gz", location.href).href;
      const head = await fetch(url, { method: "HEAD", signal: AbortSignal.any([abort.signal, AbortSignal.timeout(12000)]) });
      if (!head.ok) throw Error();
      const [{ Model }] = await Promise.all([import("vosk-browser"), audio.audioWorklet.addModule("/cafe-microphone.js")]);
      if (closed) return;
      const worker = model = new Model(url, -1);
      await new Promise<void>((resolve, reject) => {
        timeout = window.setTimeout(reject, 90000);
        worker.on("load", m => m.event === "load" && m.result ? resolve() : reject());
        worker.on("error", () => reject());
        abort.signal.addEventListener("abort", () => reject(), { once: true });
      });
      if (closed) return;
      const rate = audio.sampleRate;
      node = new AudioWorkletNode(audio, "cafe-microphone");
      node.port.onmessage = e => local?.acceptWaveformFloat(e.data, rate);
      meter.connect(node).connect(audio.destination);
      events.ready(meter);
    } catch {
      unavailable();
    } finally {
      window.clearTimeout(timeout);
    }
  }

  return {
    pause, listen,
    async connect() {
      if (!navigator.mediaDevices?.getUserMedia || !window.AudioContext) {
        return events.error((en ? "Microphone access needs a secure page." : "请在支持麦克风的安全页面打开。"));
      }
      try {
        // Vosk's acoustic models use 16 kHz. Let Web Audio resample
        // once at the source rather than transferring 48 kHz to the worker.
        try { audio = new AudioContext({ sampleRate: 16000 }); }
        catch { audio = new AudioContext(); }
        const resumed = audio.resume().catch(() => {});
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 },
        });
        if (closed) return stream.getTracks().forEach(t => t.stop());
        track = stream.getAudioTracks()[0];
        track.onended = () => { if (!closed) events.error((en ? "Microphone disconnected." : "麦克风断开了。")); };
        await resumed;
        if (closed) return;
        if (audio.state !== "running") return events.error((en ? "Audio paused. Tap to retry." : "音频暂停了，点一下重试。"));
        meter = audio.createAnalyser();
        meter.fftSize = 1024;
        meter.smoothingTimeConstant = .64;
        audio.createMediaStreamSource(stream).connect(meter);
        if (!Native || ["127.0.0.1", "localhost"].includes(location.hostname)) await startLocal();
        else events.ready(meter);
      } catch (e) {
        if (!closed) events.error(e instanceof DOMException && e.name === "NotAllowedError"
          ? (en ? "Allow microphone access and try again." : "请允许使用麦克风，再试一次。") : (en ? "Couldn’t connect to the microphone." : "没有连上麦克风。"));
      }
    },
    close() {
      if (closed) return;
      closed = true;
      abort.abort();
      pause();
      track?.stop();
      node?.port.close();
      node?.disconnect();
      model?.terminate();
      void audio?.close();
    },
  };
}
