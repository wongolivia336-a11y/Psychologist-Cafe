import { useEffect, useRef, useState } from "react";

interface Recognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: (e: {results: ArrayLike<{0: {transcript: string}}>}) => void;
  onerror: (e: {error: string}) => void;
  onend: () => void;
  onspeechstart: () => void;
  onspeechend: () => void;
}

type SpeechWindow = Window & {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
};

// Dictation only edits the draft. Sending stays a separate, explicit gesture.
export function useDictation(draft: string, write: (s: string) => void, notify: (s: string) => void) {
  const current = useRef<Recognition | null>(null);
  const original = useRef("");
  const [listening, listen] = useState(false);
  const [speaking, speak] = useState(false);

  function cancel() {
    const mic = current.current;
    current.current = null;
    mic?.abort();
    listen(false);
    speak(false);
  }

  useEffect(() => () => {
    const mic = current.current;
    current.current = null;
    mic?.abort();
  }, []);

  function start() {
    const browser = window as SpeechWindow;
    const Receiver = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
    if (!Receiver) return notify("此浏览器没有语音识别，可用输入法的麦克风。");
    if (current.current) return;
    try {
      const mic = current.current = new Receiver();
      original.current = draft;
      mic.lang = "zh-CN";
      mic.interimResults = true;
      mic.continuous = true;
      mic.onspeechstart = () => { if (mic === current.current) speak(true); };
      mic.onspeechend = () => { if (mic === current.current) speak(false); };
      mic.onresult = event => {
        if (mic !== current.current) return;
        const text = Array.from(event.results, r => r[0].transcript).join("");
        write((original.current + text).slice(0, 3000));
      };
      mic.onerror = event => {
        if (mic !== current.current) return;
        notify(event.error === "not-allowed" ? "没有麦克风权限，可以继续打字。" :
          event.error === "no-speech" ? "没有听到声音。" : "语音识别暂时不可用，可以继续打字。");
        cancel();
      };
      mic.onend = () => {
        if (mic !== current.current) return;
        current.current = null;
        listen(false);
        speak(false);
      };
      notify("");
      mic.start();
      listen(true);
    } catch {
      cancel();
      notify("语音识别暂时不可用，可以继续打字。");
    }
  }

  return {
    listening, speaking, start, cancel,
    finish: () => current.current?.stop(),
    undo: () => { cancel(); write(original.current); },
  };
}
