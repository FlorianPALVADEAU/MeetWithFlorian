import type { MetadataRoute } from "next";
import { SITE } from "./site";

export default function sitemap(): MetadataRoute.Sitemap {
  const languages = { fr: `${SITE}/fr`, en: `${SITE}/en` };
  return Object.values(languages).map((url) => ({ url, alternates: { languages } }));
}
