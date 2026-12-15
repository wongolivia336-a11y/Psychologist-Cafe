"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { guests } from "@/lib/guests";
import { Icon } from "@/components/Icon";

function Clock() {
  const [now, setNow] = useState<Date>();
  useEffect(() => {
    setNow(new Date());
    const timer = setInterval(() => setNow(new Date()), 15000);
    return () => clearInterval(timer);
  }, []);
  const hour = now?.getHours() ?? 12;
  const greeting = hour < 5 ? "夜深了" : hour < 11 ? "早上好" : hour < 14 ? "中午好" : hour < 18 ? "下午好" : "晚上好";
  return <div className="clock">
    <Icon name={hour >= 18 || hour < 5 ? "moon" : "sun"} size={19}/>
    {now ? <>{greeting}<span/><time>{now.toTimeString().slice(0, 5)}</time></> : "欢迎光临"}
  </div>;
}

export default function Lobby() {
  const router = useRouter();
  const [topic, setTopic] = useState(0);
  function seat(id: string) {
    return `/table/${id}${topic ? "?topic=" + topic : ""}`;
  }

  return <main className="lobby-shell">
    <section className="hero">
      <img className="window" src="/assets/window.webp" fetchPriority="high" alt="夕阳下的塞纳河，窗边留着一张空椅，桌上摊着书和一杯咖啡。" />
      <div className="wrap">
        <Clock />
        <h1>今天，和谁同桌？</h1>
        <p>带上你的一餐，和一位哲学家聊聊天。</p>
        <button className="primary random-seat" onClick={() => router.push(seat(guests[Math.floor(Math.random() * guests.length)].id))}>
          <Icon name="shuffle" size={18}/>随机入座
        </button>
      </div>
    </section>
    <section className="wrap menu" aria-labelledby="guests">
      <div className="menu-head">
        <h2 id="guests">今日在座</h2>
        <i>Les philosophes</i>
        <span/>
        <button className="quiet" onClick={() => setTopic((topic + 1) % guests[0].topics.length)}>
          <Icon name="reload" size={16}/>换个话题
        </button>
      </div>
      <div className="tables" aria-live="polite">
        {guests.map(guest => <Link className="seat" key={guest.id} data-guest={guest.id} href={seat(guest.id)}>
          <div className="print">
            <span className="number">Nº {guest.number}</span>
            <span className="enter"><Icon name="next" size={19}/></span>
            <div className="portrait" aria-hidden="true"/>
          </div>
          <div className="identity">
            <h3>{guest.name}</h3>
            <i>{guest.latin}</i>
            <p key={topic}>{guest.topics[topic]}</p>
          </div>
        </Link>)}
      </div>
    </section>
    <footer className="wrap lobby-footer">
      <span>在场 &nbsp; · &nbsp; Philosopher’s Café</span>
      <Link href="/notice">关于在场与隐私 <Icon name="next" size={14}/></Link>
    </footer>
  </main>;
}
