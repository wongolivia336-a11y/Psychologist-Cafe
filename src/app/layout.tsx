import type { Metadata, Viewport } from "next";
import "@fontsource/noto-serif-sc/600.css";
import "@fontsource/cormorant-garamond/latin-500-italic.css";
import "./globals.css";
import Header from "@/components/Header";
import { APPEARANCE_BOOTSTRAP } from "@/lib/appearance";

export const metadata: Metadata = {
  title: "在场 · Philosopher’s Café",
  description: "一个人吃饭时，和一位哲学家聊聊天。",
};
export const viewport: Viewport = { themeColor: "#faf7ef", interactiveWidget: "resizes-content" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: APPEARANCE_BOOTSTRAP }} /></head>
      <body>
        <Header />
        {children}
      </body>
    </html>
  );
}
