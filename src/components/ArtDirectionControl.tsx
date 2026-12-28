"use client";

import { useLanguage } from "./Language";
import { useEffect, useRef, useState } from "react";
import { hasPersonalKey, setPersonalKey } from "@/lib/ai/client";
import { Icon } from "./Icon";
import { APPEARANCE_KEY, DEFAULT_APPEARANCE, applyAppearance, readAppearance, type AppearancePreferences } from "@/lib/appearance";

function PersonalFlash({ open }: { open: boolean }) {
  const { t } = useLanguage();
  const field = useRef<HTMLInputElement>(null);
  const [active, setActive] = useState(false);
  const [error, setError] = useState(false);
  useEffect(() => {
    setActive(hasPersonalKey());
    const forget = () => {
      setPersonalKey("");
      if (field.current) field.current.value = "";
      setActive(false);
    };
    window.addEventListener("pagehide", forget);
    return () => window.removeEventListener("pagehide", forget);
  }, []);
  useEffect(() => {
    if (!open && field.current) field.current.value = "";
    if (!open) setError(false);
  }, [open]);
  function change() {
    const value = active ? "" : field.current?.value.trim();
    if ((!active && !value) || !setPersonalKey(value ?? "")) {
      setError(true);
      return;
    }
    if (field.current) field.current.value = "";
    setError(false);
    setActive(hasPersonalKey());
  }
  return <details className="privacy personal-flash">
    <summary>{active ? t("Flash · 使用个人额度", "Flash · Personal billing") : t("使用自己的 DeepSeek 密钥（可选）", "Use a personal DeepSeek key (optional)")}</summary>
    <p>{t("默认使用咖啡馆额度。启用后，密钥随本页的聊天请求经本站服务器转交 DeepSeek，费用由你的账户承担。本站不保存密钥，刷新后清除。", "The café covers chats by default. When enabled, this page sends your key through our server to DeepSeek for each chat. Your account pays. We don't save the key. Reloading clears it.")}</p>
    {!active && <input type="password" ref={field} aria-label="DeepSeek API Key" autoComplete="off" spellCheck={false}
      onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); change(); } }}
      maxLength={163} placeholder="sk-…" />}
    {error && <p role="alert">{t("请粘贴以 sk- 开头的完整密钥。", "Paste a full key starting with sk-.")}</p>}
    <div className="appearance-options"><button type="button" onClick={change}>
      {active ? t("清除并恢复默认", "Clear and use café allowance") : t("仅此页面使用", "Use on this page")}
    </button></div>
  </details>;
}

export default function ArtDirectionControl({ rain }: { rain: React.ReactNode }) {
  const { t } = useLanguage();
  const [preferences, setPreferences] = useState(DEFAULT_APPEARANCE);
  const [open, setOpen] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const current = useRef(preferences);
  const transition = useRef<{ skipTransition: () => void } | null>(null);

  useEffect(() => {
    const restore = () => { const p = readAppearance(); current.current = p; setPreferences(p); applyAppearance(p); };
    restore();
    const scheme = matchMedia("(prefers-color-scheme: dark)");
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const system = () => applyAppearance(current.current);
    scheme.addEventListener("change", system); motion.addEventListener("change", system);
    window.addEventListener("storage", restore);
    return () => { scheme.removeEventListener("change", system); motion.removeEventListener("change", system); window.removeEventListener("storage", restore); };
  }, []);

  useEffect(() => {
    if (!open) return;
    panel.current?.querySelector<HTMLButtonElement>("button")?.focus({ preventScroll: true });
    const outside = (e: PointerEvent) => {
      if (!panel.current?.contains(e.target as Node) && !trigger.current?.contains(e.target as Node)) setOpen(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); setOpen(false); trigger.current?.focus({ preventScroll: true }); }
    };
    document.addEventListener("pointerdown", outside); document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", escape); };
  }, [open]);

  function change(patch: Partial<AppearancePreferences>, animate = false) {
    const next = { ...current.current, ...patch };
    current.current = next; setPreferences(next);
    try { localStorage.setItem(APPEARANCE_KEY, JSON.stringify(next)); } catch { /* In-page settings still work. */ }
    transition.current?.skipTransition();
    const reduced = next.motion === "reduced" || (next.motion === "system" && matchMedia("(prefers-reduced-motion: reduce)").matches);
    if (animate && !reduced && document.startViewTransition) {
      transition.current = document.startViewTransition(() => applyAppearance(current.current));
    } else applyAppearance(next);
  }

  function choices<K extends "theme" | "direction" | "contrast" | "motion">(key: K, label: string, options: [AppearancePreferences[K], string][]) {
    return <fieldset><legend>{label}</legend><div className="appearance-options">
      {options.map(([value, text]) => <button key={value} type="button" aria-pressed={preferences[key] === value}
        onClick={() => change({ [key]: value }, key === "theme" || key === "direction")}>{text}</button>)}
    </div></fieldset>;
  }

  return <div className="art-direction-control" onBlur={e => {
    if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget as Node)) setOpen(false);
  }}>
    <button ref={trigger} type="button" className="appearance-trigger" aria-expanded={open} aria-controls="appearance-panel"
      aria-label={t("外观", "Appearance")} title={t("外观与雨声", "Appearance and rain")} onClick={() => setOpen(v => !v)}><Icon name="menu" size={28}/></button>
    <div ref={panel} id="appearance-panel" className="appearance-panel" inert={!open} data-open={open} aria-label={t("外观设置", "Appearance settings")}>
      <div className="appearance-title"><span>{t("光线与色调", "Light & colour")}</span><button type="button" aria-label={t("关闭外观设置", "Close appearance settings")} onClick={() => { setOpen(false); trigger.current?.focus(); }}>{t("关闭", "Close")}</button></div>
      <div className="row">{t("窗外雨声", "Rain outside")}{rain}</div>
      {choices("theme", t("明暗模式", "Theme"), [["light", t("浅色", "Light")], ["dark", t("深色", "Dark")], ["system", t("跟随系统", "Auto")]])}
      {choices("direction", t("纸张色调", "Paper"), [["gallery", t("米白", "Cream")], ["mineral", t("青瓷", "Celadon")], ["nocturnal", t("雾蓝", "Mist")]])}
      <label className="appearance-range">{t("暗度", "Light")} <span>{preferences.brightness < 92 ? t("偏暗", "Dim") : preferences.brightness > 106 ? t("偏亮", "Bright") : t("平衡", "Balanced")}</span>
        <input aria-label={t("调整场景暗度", "Adjust brightness")} type="range" min="72" max="116" value={preferences.brightness} onChange={e => change({ brightness: Number(e.target.value) })} /></label>
      <label className="appearance-range">{t("色彩浓度", "Colour")} <span>{preferences.chroma < 34 ? t("淡", "Soft") : preferences.chroma > 66 ? t("浓", "Rich") : t("适中", "Balanced")}</span>
        <input aria-label={t("调整色彩浓度", "Adjust colour intensity")} type="range" min="0" max="100" value={preferences.chroma} onChange={e => change({ chroma: Number(e.target.value) })} /></label>
      {choices("contrast", t("文字对比", "Contrast"), [["normal", t("标准", "Normal")], ["high", t("增强", "High")]])}
      {choices("motion", t("动态效果", "Motion"), [["system", t("跟随系统", "Auto")], ["reduced", t("减少", "Less")], ["full", t("完整", "Full")]])}
      {process.env.NEXT_PUBLIC_CAFE_FLASH === "1" && <PersonalFlash open={open} />}
      <details className="privacy">
        <summary>{t("关于数据与隐私", "Data and privacy")}</summary>
        <p>{t("对话和草稿保存在当前标签页，手记保存在本机。发送时，最近对话和相关手记可能发给在线模型生成回复。", "Chats and drafts are saved in this tab, notes on this device. When you send a message, recent turns and relevant notes may be sent to an online model.")}</p>
        <p>{t("通话会在你停顿后自动发送转写文字，听写只填写草稿。语音由本机模型或浏览器的语音服务识别，浏览器可能联网。咖啡馆不接收录音。", "Calls send text after a pause. Dictation fills your draft. Recognition uses a local model or your browser’s speech service, which may go online. The café receives no recordings.")}</p>
        <p>{t("发送时，服务器会收到消息、近期上下文和你带上的手记。选取照片后会将缩小的图片发给服务器。在线回答可由 DeepSeek Flash 或 Claude 生成，检索可使用 Voyage。Flash 使用当天有效的浏览器标识和匿名网络计数来限制次数，计数器不保存聊天内容。", "The server receives your message, recent context and selected notes. Picking a photo sends a small copy. Online replies may use DeepSeek Flash or Claude, and retrieval may use Voyage. Flash limits use a daily browser cookie and pseudonymous network counts. The counter stores no chat text.")}</p>
      </details>
      <button type="button" className="appearance-reset" onClick={() => change(DEFAULT_APPEARANCE, true)}>{t("恢复默认", "Reset")}</button>
    </div>
  </div>;
}
