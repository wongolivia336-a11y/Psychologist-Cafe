"use client";

import { useLanguage } from "./Language";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { Icon } from "./Icon";

export default function Dialog({ title, onClose, children, sheet = false }: {
  title: string; onClose: () => void; children: ReactNode; sheet?: boolean;
}) {
  const { t } = useLanguage();
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useId();
  useEffect(() => {
    const modal = ref.current!;
    modal.showModal();
    return () => modal.close();
  }, []);
  return <dialog ref={ref} className={sheet ? "sheet" : ""} aria-labelledby={heading}
    onCancel={event => { event.preventDefault(); onClose(); }}
    onClick={event => { if (event.target === ref.current) onClose(); }}>
    <div className="dialog-body">
      <div className="dialog-head">
        <h2 id={heading}>{title}</h2>
        <button type="button" className="icon" aria-label={t("关闭", "Close")} onClick={onClose}><Icon name="close" /></button>
      </div>
      {children}
    </div>
  </dialog>;
}
