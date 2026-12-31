import type { Lang } from "../api";
import ironman from "../../public/photos/ironman.webp";
import overbound from "../../public/photos/overbound.webp";

export const GITHUB = "https://github.com/FlorianPALVADEAU";

/** By sheet (knowledge/<id>.md): what its link opens. A sheet without a label shows no link. */
export const LINKS: Record<string, Record<Lang, string>> = {
  overbound: { fr: "Voir la page du projet", en: "See the project page" },
  "plateforme-overbound": { fr: "Voir la billetterie", en: "See the ticketing site" },
  contact: { fr: "Ouvrir le formulaire de contact", en: "Open the contact form" },
  assistant: { fr: "Voir le code de ce site", en: "See the code of this site" },
  ia: { fr: "Voir le code du portfolio", en: "See the code of the portfolio" },
  "projets-personnels": { fr: "Voir les projets sur GitHub", en: "See the projects on GitHub" },
};

/** By sheet. Photos from palvadeau.ch. */
export const PHOTOS: Record<string, { src: typeof overbound; width: number; height: number; alt: Record<Lang, string> }> = {
  overbound: { src: overbound, width: 960, height: 540, alt: { fr: "Participants et bénévoles sous l'arche, le jour de la course Overbound", en: "Participants and volunteers under the arch on the day of the Overbound race" } },
  loisirs: { src: ironman, width: 540, height: 600, alt: { fr: "Florian avec son vélo pendant un triathlon", en: "Florian with his bike during a triathlon" } },
};

/** The page of each organisation that confirms the certificate, and the code it asks for. Same data as palvadeau.ch. */
export const CERTIFICATES = [
  { name: "CKAD", href: "https://training.linuxfoundation.org/certification/verify/", code: "LF-gm9o7dmr8j" },
  { name: "AWS", href: "https://aws.amazon.com/verification", code: "093b98680b094f94971f653d5a619197" },
  { name: "PSM I", href: "https://www.scrum.org/user/1559892", code: null },
];
