import { useLanguage } from "./Language";
import { displayName, prompts } from "@/lib/locale";
import { memo, type ReactNode } from "react";
import { guestById, perspectives, opening, type Guest } from "@/lib/guests";
import { distance, wrap } from "@/lib/turntable";
import { Icon } from "./Icon";
import { useTurntable } from "./useTurntable";

const seats = ["beauvoir", "merleau-ponty", "husserl", "lacan", "zizek"].map(id => guestById(id)!);

const seatName = (g: Guest, en: boolean) => !en && g.id === "all" ? g.field : displayName(g, en, true);

// Each seat has a static, screen-printed spread. Keep the faces off the rotating layer.
const Terrace = memo(function Terrace({ index }: { index: number }) {
  return <div className="terrace" aria-hidden="true">
    <img className="street" src="/assets/cafe/terrace.webp" fetchPriority="high" alt=""/>
    <svg className="flourish" viewBox="0 0 290 96" fill="none">
      <path d="M2 88C62 48 122 74 164 28S120 5 130 45S238 35 287 14"
        stroke="currentColor" strokeWidth="1.45" strokeLinecap="round"/>
    </svg>
    <div className="registration" key={index}/>
    {seats.flatMap((g, i) => {
      const offset = distance(index, i, seats.length);
      return ["", "-side"].map(side => {
        const place = (offset !== 0) === !!side ? offset : undefined;
        return <img key={g.id + side} className="print" data-place={place} data-guest={g.id}
          src={`/assets/cafe/${g.id}${side}.webp`} fetchPriority={place === 0 ? "high" : place ? "auto" : "low"}
          alt="" draggable={false}/>;
      });
    })}
  </div>;
});

// The upper arc of an ellipse centred below the viewport. The rim, grooves
// and rotating ticks share a coordinate system, independent of viewport ratio.
const grooves = [3, 6, 10, 14, 17, 21];
const arc = "M0 100 A1000 746.41 0 0 1 1000 100";
const angle = 10.5;
const ticks = Array.from({ length: 89 }, (_, i) => {
  const major = i % 11 === 0;
  const length = major ? 12 : 4;
  return <path key={i} d={`M500 0v${length}`} transform={`rotate(${(i - 44) * angle / 11} 500 1000)`}
    vectorEffect="non-scaling-stroke" opacity={major ? .8 : .38}/>;
});

function Rim({ phase, disabled, seek }: { phase: number; disabled: boolean; seek: (i: number) => void }) {
  const { en, t } = useLanguage();
  return <>
    <svg className="lip" viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true">
      <path d={arc + "V102H0Z"} fill="currentColor"/>
    </svg>
    <div className="platter">
      <svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true">
        <g fill="none" stroke="currentColor">
          <path d={arc} strokeWidth="1.25" vectorEffect="non-scaling-stroke"/>
          <path d={arc} transform="translate(0 -4)" opacity=".26" vectorEffect="non-scaling-stroke"/>
          <g className="grooves" strokeWidth=".65">
            {grooves.map(y => <path key={y} d={arc} transform={`translate(0 ${y})`} vectorEffect="non-scaling-stroke"/>)}
          </g>
          <g transform={`scale(1 .74641) rotate(${-(phase % 1) * angle} 500 1000)`}>{ticks}</g>
        </g>
      </svg>
      {seats.map((g, i) => {
        const d = distance(phase, i, seats.length);
        const a = d * angle * Math.PI / 180;
        return <button key={g.id} className="seat-dot" disabled={disabled} data-drag
          style={{left: (50 + 100 * Math.sin(a)) + "%", top: 746.41 * (1 - Math.cos(a)) + "%",
            opacity: Math.min(1, (2.5 - Math.abs(d)) * 4)}}
          onClick={() => seek(i)} title={seatName(g, en)} aria-label={t("转到", "Turn to ") + displayName(g, en)}>
          <span className="side-label" aria-hidden="true"
            style={{ rotate: (d * 7.85) + "deg", opacity: Math.max(0, Math.min(1, Math.abs(d) * 3 - 2, (1.78 - Math.abs(d)) * 4)) }}>
            {displayName(g, en)}
          </span>
          <i style={{scale: 1 + Math.max(0, 1 - Math.abs(d) * 1.8)}}/>
        </button>;
      })}
      <span className="needle"/>
    </div>
  </>;
}

type Props = {
  guest: Guest;
  choose: (guest: Guest) => void;
  busy: boolean;
  quiet: boolean;
  active: boolean;
  children: ReactNode;
};

export default function RoundTable({ guest, choose, busy, quiet, active, children }: Props) {
  const { en, t } = useLanguage();
  const index = Math.max(0, seats.findIndex(g => g.id === guest.id));
  const locked = busy || quiet;
  const { phase, moving, advance, seek, bind } = useTurntable(index, seats.length, locked, i => choose(seats[i]));
  const print = moving ? wrap(Math.round(phase), seats.length) : index;
  const preview = moving ? seats[print] : guest;

  return <div {...bind} className="round-table" data-moving={moving}>
    <div className="scene">
      <Terrace index={print}/>
      {!locked && [-1, 1].map(d => <button key={d} tabIndex={-1} data-drag
        aria-label={t("与", "Talk to ") + displayName(seats[wrap(print + d, seats.length)], en) + t("交谈", "")}
        className={d < 0 ? "left-seat" : "right-seat"} onClick={() => advance(d)}/>)}
    </div>
    <section className="tabletop" aria-label={t("圆桌", "Round table")}>
      <Rim phase={phase} disabled={locked} seek={seek}/>
      <img className="tulip" src="/assets/cafe/tulip.webp" alt="" draggable={false}/>
      <img className="coffee" src="/assets/cafe/coffee.webp" alt="" draggable={false}/>
      {!quiet && <div className="selector">
        <button type="button" aria-label={t("上一席", "Previous guest")} disabled={busy} onClick={() => advance(-1)}><Icon name="back" size={25}/></button>
        <label className="seat-name" title={t("选择视角", "Choose a guest")}>
          <span aria-live="polite" aria-atomic="true" className="sr">{seatName(guest, en)}</span>
          <span className="names" aria-hidden="true">
            {seats.map((g, i) => {
              const d = distance(phase, i, seats.length);
              return <span key={g.id} style={{ transform: `translateX(${d * 100}%) rotate(${d * 8}deg)`,
                opacity: Math.max(0, 1 - Math.abs(d) * 1.12) }}>
                {guest.id === "all" && !moving && i === index ? seatName(guest, en) : seatName(g, en)}
              </span>;
            })}
          </span>
          <select aria-label={t("选择视角", "Choose a guest")} value={guest.id} disabled={busy || moving} onChange={e => {
            const next = guestById(e.target.value)!;
            if (next.id === "all" || guest.id === "all") choose(next);
            else seek(seats.indexOf(next));
          }}>
            {perspectives.map(view => <option value={view.id} key={view.id}>{seatName(view, en)}</option>)}
          </select>
        </label>
        <button type="button" aria-label={t("下一席", "Next guest")} disabled={busy} onClick={() => advance(1)}><Icon name="arrow" size={25}/></button>
      </div>}
      {!quiet && !active && <h1 className="opening" key={preview.id}>
        {(en ? prompts : opening)[preview.id].map(part => <span key={part}>{part}</span>)}
      </h1>}
      {children}
    </section>
  </div>;
}
