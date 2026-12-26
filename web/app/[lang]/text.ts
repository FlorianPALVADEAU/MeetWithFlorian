import type { Lang } from "../api";

const site = (lang: Lang) => ({
  home: `https://www.palvadeau.ch/${lang}`,
  contact: `https://www.palvadeau.ch/${lang}#contact`,
  cv: `https://www.palvadeau.ch/cv/${lang}/Florian_PALVADEAU_CV.pdf`,
});

export const TEXT = {
  fr: {
    ...site("fr"),
    other: { lang: "en", label: "EN", name: "English version" },
    pageTitle: "Meet Florian | Florian Palvadeau, développeur full-stack",
    description:
      "Discutez avec l'IA de Florian Palvadeau, développeur full-stack : son parcours, ses projets, sa façon de travailler.",
    skip: "Aller à la question",
    newTab: "nouvel onglet",
    badge: "Ouvert aux opportunités, Suisse",
    title: "Faisons connaissance.",
    lead: "Je suis Florian Palvadeau, développeur full‑stack. Ici, c'est mon IA qui répond à ma place, à partir de ce que je lui ai raconté. Rien n'est enregistré.",
    pick: "Choisissez une question, ou posez la vôtre.",
    next: "Et ensuite ?",
    question: "Votre question",
    send: "Envoyer",
    you: "Vous :",
    ai: "IA",
    typing: "Réponse en cours…",
    sources: "D'après",
    note: "Réponses d'une IA, qui peut se tromper.",
    restart: "Recommencer",
    retry: "Réessayer",
    over: "On a bien discuté ! Cette conversation est arrivée au bout. Le vrai Florian peut prendre la suite.",
    failures: {
      network: "Je n'ai pas réussi à répondre. Vérifiez votre connexion, puis réessayez.",
      daily_limit:
        "J'ai beaucoup parlé aujourd'hui. Jusqu'à demain, je ne réponds plus qu'aux questions proposées. Pour le reste, écrivez au vrai Florian.",
    },
  },
  en: {
    ...site("en"),
    other: { lang: "fr", label: "FR", name: "Version française" },
    pageTitle: "Meet Florian | Florian Palvadeau, full-stack developer",
    description:
      "Talk with the AI of Florian Palvadeau, a full-stack developer: his background, his projects, the way he works.",
    skip: "Skip to the question",
    newTab: "new tab",
    badge: "Open to positions, Switzerland",
    title: "Nice to meet you.",
    lead: "I'm Florian Palvadeau, a full‑stack developer. Here, my AI answers for me, from what I have told it. Nothing is saved.",
    pick: "Pick a question, or ask your own.",
    next: "What next?",
    question: "Your question",
    send: "Send",
    you: "You:",
    ai: "AI",
    typing: "Writing an answer…",
    sources: "Based on",
    note: "Answers from an AI, which can be wrong.",
    restart: "Start again",
    retry: "Try again",
    over: "That was a good talk! This conversation has reached its end. The real Florian can take it from here.",
    failures: {
      network: "I couldn't answer. Check your connection, then try again.",
      daily_limit:
        "I've talked a lot today. Until tomorrow, I only answer the suggested questions. For anything else, write to the real Florian.",
    },
  },
} as const satisfies Record<Lang, unknown>;

export const isLang = (value: string): value is Lang => Object.hasOwn(TEXT, value);
