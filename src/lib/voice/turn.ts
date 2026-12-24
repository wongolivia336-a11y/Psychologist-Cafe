// Hold a short pause after a final fragment, so a breath needn't start a new turn.
export function collectTurn(preview: (text: string) => void, commit: (text: string) => void, pauseMs = 520) {
  function join(a: string, b: string) {
    return /[a-z0-9.,!?]$/i.test(a) && /^[a-z0-9]/i.test(b) ? a + " " + b : a + b;
  }
  let final = "", interim = "";
  let timer: ReturnType<typeof setTimeout> | undefined;
  function clear() {
    clearTimeout(timer);
    final = interim = "";
  }
  function flush() {
    const words = join(final, interim).trim();
    clear();
    if (words) commit(words);
  }
  function update(fragment: string, complete: boolean) {
    if (!fragment || (!complete && fragment === interim)) return;
    if (complete) {
      final = join(final, fragment);
      interim = "";
    } else interim = fragment;
    clearTimeout(timer);
    preview(join(final, interim));
    if (complete) timer = setTimeout(flush, pauseMs);
  }
  return { update, clear, flush };
}

// The model streams arbitrary UTF-8 chunks. Speak each finished phrase just once.
export function splitSpeech(text: string, done = false, first = true) {
  const parts: string[] = [];
  let offset = 0;
  for (const match of text.matchAll(/[。！？!?；\n]+[”」』）]?|[.,;](?=\s)|[，、：]/g)) {
    const end = match.index! + match[0].length;
    // Let the first natural pause start audio while the rest is synthesized.
    const opening = first && parts.length === 0;
    const threshold = match[0] === "," ? (opening ? 14 : 36) : (opening ? 7 : 14);
    if (/[,，、：]/.test(match[0]) && end - offset < threshold) continue;
    parts.push(text.slice(offset, end));
    offset = end;
  }
  if (done) parts.push(text.slice(offset));
  // Long English phrases must not split a spoken word between clips.
  function clips(part: string) {
    const pieces: string[] = [];
    while (part.length > 120) {
      const boundary = part.lastIndexOf(" ", 120);
      const end = boundary >= 60 ? boundary : /[\uD800-\uDBFF]/.test(part[119]) ? 119 : 120;
      pieces.push(part.slice(0, end));
      part = part.slice(end);
    }
    return [...pieces, part];
  }
  return {
    phrases: parts.flatMap(clips)
      .map(s => s.replace(/[*#_\x60]/g, "").trim())
      .filter(s => /[\p{L}\p{N}]/u.test(s)),
    tail: done ? "" : text.slice(offset),
  };
}
