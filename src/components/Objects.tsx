import { useLanguage } from "./Language";
import { useState } from "react";
import type { TurnInput } from "@/lib/ai/contract";
import Dialog from "./Dialog";

type MemoryKey = "coin" | "photo" | "plate" | "key" | "uniform" | "letter";

const MEMORY_OBJECTS: { key: MemoryKey; name: string; english: string }[] = [
  { key: "coin", name: "一枚旧硬币", english: "An old coin" },
  { key: "photo", name: "一张全家福", english: "A family photo" },
  { key: "plate", name: "一个空盘子", english: "An empty plate" },
  { key: "key", name: "一把钥匙", english: "A key" },
  { key: "uniform", name: "一件校服", english: "A school uniform" },
  { key: "letter", name: "一封没寄出的信", english: "An unsent letter" },
];


function ObjectGlyph({ kind }: { kind: MemoryKey }) {
  const common = {
    width: 27,
    height: 27,
    viewBox: "0 0 27 27",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.2,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };

  if (kind === "coin") {
    return <svg {...common}><circle cx="13.5" cy="13.5" r="8" /><path d="M10.5 10.5c2-1.4 4.9-.8 5.7 1.2.7 1.9-.8 3.2-2.7 3.2-1.8 0-2.8.8-2.3 2.1.5 1.4 2.5 2 4.4 1.1" /></svg>;
  }

  if (kind === "photo") {
    return <svg {...common}><rect x="5" y="6.5" width="17" height="14" rx="1" /><circle cx="10" cy="11" r="1.6" /><path d="m7 18 4.2-4 3.2 2.7 2.4-2.1 3.2 3.4" /></svg>;
  }

  if (kind === "plate") {
    return <svg {...common}><ellipse cx="13.5" cy="14" rx="9" ry="6" /><ellipse cx="13.5" cy="13.3" rx="6.6" ry="3.8" /><path d="M4.5 14c.7 3.3 4.5 5.6 9 5.6s8.3-2.3 9-5.6" /></svg>;
  }

  if (kind === "key") {
    return <svg {...common}><circle cx="9.5" cy="11" r="3.4" /><path d="m12 13.5 8.5 8.5M17 18.5l2-2M14.8 16.3l2-2" /></svg>;
  }

  if (kind === "uniform") {
    return <svg {...common}><path d="m9 6 4.5 3L18 6l3.8 3.1-2.2 4.1-2.2-1.4v9.1H9.6v-9.1l-2.2 1.4-2.2-4.1L9 6Z" /><path d="M13.5 9v11.9M11.5 12h4" /></svg>;
  }

  return <svg {...common}><path d="M5 7.5h17v12H5z" /><path d="m5.5 8 8 6 8-6M5 19l5.8-5.2M22 19l-5.8-5.2" /></svg>;
}


export type Keepsake = NonNullable<TurnInput["memory"]> & { key: MemoryKey };

export default function Objects({ current, onChange, onClose }: {
  current: Keepsake | null; onChange: (value: Keepsake | null) => void; onClose: () => void;
}) {
  const { t } = useLanguage();
  const [item, select] = useState(MEMORY_OBJECTS.find(i => i.key === current?.key) ?? MEMORY_OBJECTS[0]);
  const [label, setLabel] = useState(current?.label ?? "");
  return <Dialog title={t("放一件物品", "Bring an object")} onClose={onClose}>
    <div className="objects">{MEMORY_OBJECTS.map(object =>
      <button key={object.key} aria-pressed={item === object} onClick={() => select(object)}>
        <ObjectGlyph kind={object.key}/>{t(object.name, object.english)}
      </button>)}</div>
    <textarea placeholder={t("它有什么来历？（选填）", "What’s its story? (optional)")} aria-label={t("物品说明", "Object description")} rows={2} maxLength={200}
      value={label} onChange={e => setLabel(e.target.value)}/>
    <div className="actions">
      {current && <button className="secondary" onClick={() => onChange(null)}>{t("收起", "Remove")}</button>}
      <button className="primary" onClick={() => onChange({ object: t(item.name, item.english), key: item.key, label })}>{t("放在桌上", "Put on the table")}</button>
    </div>
  </Dialog>;
}
