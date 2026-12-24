import { greetingFor, voices, type Voice } from "./voices";

export type Clip = AudioBuffer | null;

// Open the sound device on the original tap, not after a network round trip.
// Separate from the 16 kHz input graph so playback keeps its full bandwidth.
export function createSpeaker() {
  let audio: AudioContext | undefined;
  let meter: AnalyserNode | undefined;
  let volume: GainNode | undefined;
  const lifetime = new AbortController();
  let warming: Promise<void> | undefined;
  try {
    audio = new AudioContext();
    meter = audio.createAnalyser();
    meter.fftSize = 1024;
    volume = audio.createGain();
    meter.connect(volume).connect(audio.destination);
    wake();
  } catch { /* Try the system voice if Web Audio is unavailable. */ }

  function wake() {
    if (audio?.state === "suspended") void audio.resume().catch(() => {});
    window.speechSynthesis?.getVoices();
  }

  function warm(path: string) {
    return fetch(path, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ warm: true }),
      signal: AbortSignal.any([lifetime.signal, AbortSignal.timeout(40000)]),
    }).then(response => response.body?.cancel()).catch(() => {});
  }

  function prime(voice: Voice) {
    if (warming || process.env.NEXT_PUBLIC_CAFE_HOSTED_VOICE !== "1" || voices[voice].model !== "zipvoice") return;
    // Start both downloads on mic grant. A preview tap only plays a static file.
    // The greeting and the next audio clip never wait on the chat request.
    warming = warm("/api/mandarin");
    void warm("/api/chat");
  }

  async function prepare(text: string, voice: Voice, signal: AbortSignal): Promise<Clip> {
    if (!audio || signal.aborted) return null;
    try {
      const cloud = process.env.NEXT_PUBLIC_CAFE_HOSTED_VOICE === "1" && voices[voice].model === "zipvoice";
      const welcome = (cloud || voices[voice].model !== "zipvoice") && text === greetingFor(voice);
      if (cloud && !welcome && warming) await warming;
      signal.throwIfAborted();
      const path = cloud ? "/audio/welcome-" + voice + ".mp3" : "/audio/" + voice + ".wav";
      const response = await fetch(welcome ? path : cloud ? "/api/mandarin" : "/api/voice", {
        ...(!welcome && {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ voice, text }),
        }),
        signal: AbortSignal.any([signal, AbortSignal.timeout(welcome ? 4000 : voices[voice].model === "zipvoice" ? 44000 : 20000)]),
      });
      // Fall back for this phrase only. The local worker can restart mid-call.
      if (!response.ok) return null;
      const buffer = await audio.decodeAudioData(await response.arrayBuffer());
      if (buffer.duration < .08 || !buffer.getChannelData(0).some(sample => Math.abs(sample) > .001)) return null;
      return buffer;
    } catch {
      return null;
    }
  }

  async function play(clip: Clip, text: string, signal: AbortSignal, started: (meter?: AnalyserNode) => void) {
    if (signal.aborted) return false;
    if (clip && audio && meter) {
      try {
        if (audio.state !== "running") {
          await Promise.race([audio.resume(), new Promise(resolve => setTimeout(resolve, 900))]);
        }
        if (signal.aborted) return false;
        if (audio.state === "running") {
          const source = audio.createBufferSource();
          source.buffer = clip;
          source.connect(meter);
          const playing = meter;
          return await new Promise<boolean>((resolve, reject) => {
            function finish(ok: boolean) {
              signal.removeEventListener("abort", cancel);
              clearTimeout(timer);
              source.onended = null;
              source.disconnect();
              resolve(ok);
            }
            function cancel() {
              finish(false);
              source.stop();
            }
            const timer = setTimeout(cancel, clip.duration * 1000 + 2200);
            signal.addEventListener("abort", cancel, { once: true });
            source.onended = () => finish(true);
            try {
              source.start();
              started(playing);
            } catch (e) {
              reject(e);
              finish(false);
            }
          });
        }
      } catch { /* The output device changed. Retry with the device reader. */ }
    }
    return deviceSpeech(text, signal, () => started());
  }

  function duck(active: boolean) {
    if (!audio || !volume) return;
    const time = audio.currentTime;
    volume.gain.cancelScheduledValues(time);
    volume.gain.setTargetAtTime(active ? .16 : 1, time, active ? .018 : .055);
  }
  return { prepare, play, wake, duck, prime, close() { lifetime.abort(); void audio?.close(); } };
}
export type Speaker = ReturnType<typeof createSpeaker>;

// Some embedded browsers fire only "end" without ever starting a voice.
function deviceSpeech(text: string, signal: AbortSignal, started: () => void) {
  const synth = window.speechSynthesis;
  if (signal.aborted || !synth || !window.SpeechSynthesisUtterance) return false;
  return new Promise<boolean>(resolve => {
    const line = new SpeechSynthesisUtterance(text);
    const en = !/\p{Script=Han}/u.test(text) && /[a-z]/i.test(text);
    line.lang = en ? "en-US" : "zh-CN";
    const voices = synth.getVoices().filter(v => en ? /^en/i.test(v.lang) : /^zh[-_](CN|Hans)/i.test(v.lang));
    const voice = voices.find(v => /natural|neural|premium/i.test(v.name)) || voices[0];
    if (voice) line.voice = voice;
    let began = false;
    let timer = window.setTimeout(cancel, 3500);
    function finish(ok: boolean) {
      signal.removeEventListener("abort", cancel);
      window.clearTimeout(timer);
      line.onstart = line.onend = line.onerror = null;
      resolve(ok);
    }
    function cancel() {
      finish(false);
      synth.cancel();
    }
    line.onstart = () => {
      began = true;
      window.clearTimeout(timer);
      timer = window.setTimeout(cancel, Math.max(8000, text.length * 650));
      started();
    };
    line.onend = () => finish(began);
    line.onerror = () => finish(false);
    signal.addEventListener("abort", cancel, { once: true });
    try {
      if (synth.paused) synth.resume();
      synth.speak(line);
    } catch { finish(false); }
  });
}
