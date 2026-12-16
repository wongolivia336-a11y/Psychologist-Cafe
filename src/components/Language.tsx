"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { Language } from "@/lib/locale";

const Locale = createContext<{ lang: Language; change: (next: Language) => void }>({ lang: "zh", change: () => {} });

export function LanguageProvider({ children, initial = "zh" }: { children: ReactNode; initial?: Language }) {
  const [lang, set] = useState<Language>(initial);
  useEffect(() => {
    function restore() {
      const requested = new URL(location.href).searchParams.get("lang");
      if (requested === "en" || requested === "zh") return set(requested);
      if (location.pathname === "/en") return set("en");
      try { set(localStorage.getItem("cafe:language") === "en" ? "en" : "zh"); } catch { set("zh"); }
    }
    restore();
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, []);
  useEffect(() => {
    document.documentElement.lang = lang === "en" ? "en" : "zh-CN";
    document.title = lang === "en" ? "Philosopher’s Café · 在场" : "在场 · Philosopher’s Café";
  }, [lang]);

  function change(next: Language) {
    set(next);
    try { localStorage.setItem("cafe:language", next); } catch { /* URL still works */ }
    const url = new URL(location.href);
    if (url.pathname === "/" || url.pathname === "/en") {
      url.pathname = next === "en" ? "/en" : "/";
      url.searchParams.delete("lang");
      if (next === "zh") url.searchParams.set("lang", next);
    } else url.searchParams.set("lang", next);
    window.history.replaceState(window.history.state, "", url);
  }
  return <Locale.Provider value={{ lang, change }}>{children}</Locale.Provider>;
}

export function useLanguage() {
  const { lang, change } = useContext(Locale);
  const en = lang === "en";
  return { lang, en, change, t: (zh: string, english: string) => en ? english : zh };
}
