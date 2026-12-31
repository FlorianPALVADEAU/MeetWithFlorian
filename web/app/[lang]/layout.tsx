import type { Metadata, Viewport } from "next";
import { Geist } from "next/font/google";
import { notFound } from "next/navigation";
import "./globals.css";
import { SITE } from "../site";
import { isLang, TEXT } from "./text";

const geist = Geist({ subsets: ["latin"], variable: "--font-geist" });

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fafaf9" },
    { media: "(prefers-color-scheme: dark)", color: "#0a0a0b" },
  ],
  interactiveWidget: "resizes-visual", // as on iOS: the page makes room for the phone keyboard by itself (chat.tsx)
};

export async function generateMetadata({ params }: LayoutProps<"/[lang]">): Promise<Metadata> {
  const { lang } = await params;
  if (!isLang(lang)) return {};
  const { pageTitle: title, description } = TEXT[lang];
  return {
    metadataBase: new URL(SITE),
    title,
    description,
    alternates: { canonical: `/${lang}`, languages: { fr: "/fr", en: "/en" } },
    openGraph: { type: "website", url: `/${lang}`, siteName: "Meet Florian", title, description, locale: lang === "fr" ? "fr_FR" : "en_GB", images: [{ url: "/share.jpg", width: 1200, height: 630, alt: title }] },
    twitter: { card: "summary_large_image" },
  };
}

export default async function Layout({ children, params }: LayoutProps<"/[lang]">) {
  const { lang } = await params;
  if (!isLang(lang)) notFound();
  return (
    <html lang={lang} className={geist.variable}>
      <body>{children}</body>
    </html>
  );
}
