const normalize = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

// Keep the recognizer's first partial so the beginning of an interruption
// survives. Hardware echo cancellation does most of the work. Discard obvious
// repetitions of the currently playing words before taking the floor.
export function isInterruption(words: string, final: boolean, playback: string) {
  const heard = normalize(words);
  if (!heard) return false;
  const reference = normalize(playback);
  // A final standalone command wins over a substring of a longer reply.
  // While recognition is still partial, let the echo filter do its work.
  if (final && heard !== reference && /^(停|等下|等等|慢点|打住|stop|wait)$/i.test(heard)) return true;
  if (reference.includes(heard)) return false;
  if (/^(停|不|等下|等等|慢点|打住|stop|wait|no)$/i.test(heard)) return true;
  if (!final && heard.length < (/\p{Script=Han}/u.test(heard) ? 2 : 3)) return false;
  if (reference.length >= 4 && heard.length >= 4) {
    let matches = 0;
    for (let i = 1; i < heard.length; i++) {
      if (reference.includes(heard.slice(i - 1, i + 1))) matches++;
    }
    if (matches >= (heard.length - 1) * .68) return false;
  }
  return true;
}

// Briefly lower the reply on sustained near-end speech. A knock or breath
// may attenuate the voice but can never cancel a turn by itself.
export function monitorSpeech(meter: Pick<AnalyserNode, "fftSize" | "getFloatTimeDomainData">, duck: (active: boolean) => void) {
  const samples = new Float32Array(meter.fftSize);
  let speech = 0, quiet = 0, lowered = false;
  const timer = window.setInterval(() => {
    meter.getFloatTimeDomainData(samples);
    let power = 0;
    for (const x of samples) power += x * x;
    if (power / samples.length > .018 ** 2) {
      speech++;
      quiet = 0;
    } else {
      speech = 0;
      quiet++;
    }
    if (!lowered && speech >= 3) duck(lowered = true);
    if (lowered && quiet >= 6) duck(lowered = false);
  }, 32);
  return () => {
    window.clearInterval(timer);
    if (lowered) duck(false);
  };
}
