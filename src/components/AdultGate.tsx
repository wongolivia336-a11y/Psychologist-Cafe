"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ADULT_SESSION_KEY } from "@/lib/notice";
import type { Guest } from "@/lib/guests";
import Dialog from "./Dialog";
import { Icon } from "./Icon";

export default function AdultGate({ guest, children }: { guest: Guest; children: ReactNode }) {
  const [confirmed, setConfirmed] = useState<boolean>();
  const router = useRouter();

  useEffect(() => {
    try { setConfirmed(sessionStorage.getItem(ADULT_SESSION_KEY) === "yes"); }
    catch { setConfirmed(false); }
  }, []);

  if (confirmed === undefined) return <div aria-busy="true"/>;
  if (confirmed) return <>{children}</>;

  return <Dialog title={`与${guest.short}同桌`} onClose={() => router.replace("/")}>
    <div className="invitation" data-guest={guest.id}>
      <div className="profile-art"><div className="portrait"/></div>
      <p>这里是面向成年人的 AI 哲学咖啡馆。只有你选择保存的手记会留在本机。</p>
    </div>
    <div className="actions">
      <Link href="/notice" className="small-link">了解更多</Link>
      <button className="primary adult-gate__confirm" onClick={() => {
        try { sessionStorage.setItem(ADULT_SESSION_KEY, "yes"); } catch { /* Private browsing */ }
        setConfirmed(true);
      }}>我已成年，入座 <Icon name="arrow"/></button>
    </div>
  </Dialog>;
}
