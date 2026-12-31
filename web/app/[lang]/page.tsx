import { notFound } from "next/navigation";
import type { Lang } from "../api";
import { Chat } from "./chat";
import { isLang } from "./text";

const API = process.env.API_URL ?? "http://127.0.0.1:8000";

/** The first questions are in the first HTML. If the API is late or down, the browser asks for them again. */
async function firstQuestions(lang: Lang): Promise<string[]> {
  try {
    const response = await fetch(new URL(`api/suggestions?lang=${lang}`, API), { cache: "no-store", signal: AbortSignal.timeout(2000) });
    return response.ok ? await response.json() : [];
  } catch {
    return [];
  }
}

export default async function Page({ params }: PageProps<"/[lang]">) {
  const { lang } = await params;
  if (!isLang(lang)) notFound();
  return <Chat initialLang={lang} firstQuestions={await firstQuestions(lang)} />;
}
