import type { Metadata } from "next";
import { Cafe } from "@/components/Cafe";

const title = "Philosopher’s Café";
const description = "A table in Paris. Five thinkers. Bring a question from your day, by voice or in writing.";
export const metadata: Metadata = {
  title, description,
  openGraph: { title, description, locale: "en_US" },
  twitter: { card: "summary", title, description },
};

export default function EnglishHome() {
  return <Cafe language="en"/>;
}
