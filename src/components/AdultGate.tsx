"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ADULT_SESSION_KEY } from "@/lib/notice";
import Dialog from "./Dialog";
import { Icon } from "./Icon";

export default function AdultGate({ children }: { children: ReactNode }) {
  const [confirmed, setConfirmed] = useState<boolean>();
  const router = useRouter();

  useEffect(() => {
    try { setConfirmed(sessionStorage.getItem(ADULT_SESSION_KEY) === "yes"); }
    catch { setConfirmed(false); }
  }, []);

  if (confirmed === undefined) return <div aria-busy="true"/>;
  if (confirmed) return <>{children}</>;

  return <Dialog title="入座之前" onClose={() => router.replace("/")}>
    <p>这里是为成年人开放的 AI 哲学咖啡馆。谈话结束后，只有你主动写下的手记会留在本机。</p>
    <div className="actions">
      <Link href="/notice" className="small-link">了解更多</Link>
      <button className="primary adult-gate__confirm" onClick={() => {
        try { sessionStorage.setItem(ADULT_SESSION_KEY, "yes"); } catch { /* Private browsing */ }
        setConfirmed(true);
      }}>我已成年，入座 <Icon name="arrow"/></button>
    </div>
  </Dialog>;
}
