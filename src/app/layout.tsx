import type { Metadata, Viewport } from "next";
import "@fontsource/noto-serif-sc/600.css";
import "@fontsource/cormorant-garamond/latin-500-italic.css";
import "./globals.css";
import { APPEARANCE_BOOTSTRAP } from "@/lib/appearance";

export const metadata: Metadata = {
  title: "在场 · Philosopher’s Café",
  description: "随手写下一个念头，和哲学家的作品对话。",
};
export const viewport: Viewport = { themeColor: "#faf9f6", interactiveWidget: "resizes-content" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: APPEARANCE_BOOTSTRAP }} /></head>
      <body>
        {children}
      </body>
    </html>
  );
}
