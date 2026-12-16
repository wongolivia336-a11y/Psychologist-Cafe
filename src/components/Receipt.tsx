"use client";

import { useLanguage } from "./Language";
import { useEffect, useState } from "react";
import type { Guest } from "@/lib/guests";
import Dialog from "./Dialog";
import { Icon } from "./Icon";

const ink = "#302b25";
const accent = "#ae4624";
const song = '600 31px "Noto Serif SC", "Songti SC", SimSun, serif';

function wrap(ctx: CanvasRenderingContext2D, text: string, width: number) {
  const lines: string[] = [];
  for (const paragraph of text.split(/\n+/)) {
    let line = "";
    for (const char of paragraph.match(/[a-zA-ZÀ-ž’\x27-]+|./gu) ?? []) {
      if (ctx.measureText(line + char).width > width && !/[，。？！、；」”]/u.test(char)) {
        lines.push(line);
        line = "";
      }
      line += char;
    }
    if (line) lines.push(line);
  }
  return lines;
}

// Render the same artwork for preview and download. No text leaves the browser.
async function print(guest: Guest, text: string, when: Date, en: boolean) {
  const art = new Image();
  art.src = guest.id === "all" ? "/assets/walk.webp" : "/assets/portraits.webp";
  await Promise.all([art.decode(), document.fonts.load(song, text), document.fonts.ready]);
  const page = document.createElement("canvas");
  const ctx = page.getContext("2d")!;
  ctx.font = song;
  const lines = wrap(ctx, text, 560);
  const width = 700;
  const height = Math.max(920, 740 + 53 * lines.length);
  page.width = width;
  page.height = height;

  ctx.fillStyle = "#fbf6e9";
  ctx.fillRect(0, 0, width, height);
  ctx.globalCompositeOperation = "multiply";
  const n = Number(guest.number) - 1;
  const side = art.naturalWidth / 2;
  if (guest.id === "all") ctx.drawImage(art, 0, 164, width, width / 3);
  else ctx.drawImage(art, (n % 2) * side, Math.floor(n / 2) * side, side, side, 218, 171, 264, 264);
  ctx.globalCompositeOperation = "source-over";

  function label(value: string, y: number, font: string, color = ink, x = 350) {
    ctx.fillStyle = color;
    ctx.textAlign = "center";
    ctx.font = font;
    ctx.fillText(value, x, y);
  }
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.5;
  ctx.setLineDash([5, 8]);
  for (const y of [138, height - 127]) {
    ctx.beginPath();
    ctx.moveTo(52, y);
    ctx.lineTo(648, y);
    ctx.stroke();
  }
  label("在 场", 63, song);
  label("Philosopher’s Café", 108, 'italic 500 37px "Cormorant Garamond", Georgia, serif');
  if (guest.id !== "all") label("Nº " + guest.number, 210, "italic 30px Georgia", accent, 107);
  label(en ? guest.latin : guest.name, 489, song);
  label(en ? guest.name : guest.latin, 532, 'italic 500 34px "Cormorant Garamond", Georgia, serif');
  label("“", 630, "76px Georgia", accent);
  lines.forEach((line, i) => label(line, 655 + i * 53, song));
  label(when.toLocaleDateString("sv-SE") + "    " + when.toTimeString().slice(0, 5), height - 76, "24px monospace");
  label(en ? "CAFÉ   /   CONVERSATION" : "在 场   /   谈 话 摘 录", height - 36, "19px sans-serif", accent);
  return page.toDataURL("image/png");
}

export function Receipt({ guest, quotes, onClose }: { guest: Guest; quotes: string[]; onClose: () => void }) {
  const { t, en } = useLanguage();
  const [index, setIndex] = useState(quotes.length - 1);
  const [when] = useState(() => new Date());
  const [url, setUrl] = useState("");
  const [failed, setFailed] = useState(false);
  const quote = quotes[index];

  useEffect(() => {
    let stale = false;
    setUrl("");
    setFailed(false);
    print(guest, quote, when, en).then(src => {
      if (!stale) setUrl(src);
    }).catch(() => { if (!stale) setFailed(true); });
    return () => { stale = true; };
  }, [guest, quote, when, en]);

  return <Dialog title={t("带走一张小票", "A receipt to keep")} onClose={onClose}>
    <div className="receipt">
      {url ? <img src={url} alt={quote}/> : <p>{failed ? t("印制失败，请重新打开。", "Couldn’t print. Try opening this again.") : t("正在印制…", "Printing…")}</p>}
    </div>
    <div className="actions">
      {quotes.length > 1 && <button className="quiet" onClick={() => setIndex((index + 1) % quotes.length)}><Icon name="reload" size={15}/>{t("换一句", "Another line")}</button>}
      {url && <a className="primary" href={url} download={`${en ? "Cafe-" + guest.id : "在场-" + guest.short}-${when.getTime()}.png`}>{t("保存图片", "Save image")} <Icon name="down" size={16}/></a>}
    </div>
  </Dialog>;
}
