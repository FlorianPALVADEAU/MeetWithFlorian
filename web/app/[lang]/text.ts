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
    lead: "Je suis Florian Palvadeau, développeur full‑stack. Ici, c'est mon IA qui répond à ma place, à partir de ce que je lui ai raconté.",
    desk: "Objets du bureau",
    objects: {
      monitor: { label: "Mon travail", question: "Que fais-tu chez JCDecaux ?" },
      medal: { label: "Overbound", question: "C'est quoi, Overbound ?" },
      certificates: { label: "Certifications", question: "Quelles certifications as-tu ?" },
    },
    pick: "Questions proposées",
    next: "Et ensuite ?",
    question: "Écrire une question",
    send: "Envoyer",
    you: "Vous :",
    ai: "IA",
    typing: "Réponse en cours…",
    credits: { title: "Crédits", view: "Photo de Genève", changed: "recadrée et modifiée", furniture: "Meubles :" },
    note: "Une IA répond et peut se tromper.",
    privacy: {
      title: "Confidentialité",
      text: [
        "Cette page est un projet personnel de Florian Palvadeau, qui en est responsable.",
        "La conversation est gardée le temps de l'échange, dans une base de données temporaire. Elle est effacée après 30 minutes sans activité, ou tout de suite avec « Recommencer ». Elle n'est ni archivée, ni relue. Votre adresse IP y est gardée 10 minutes, seulement pour limiter les abus.",
        "Les questions proposées ont une réponse déjà écrite. Une autre question peut être envoyée, avec le début de la conversation, à un modèle de langage sur Amazon Bedrock, dans l'Union européenne. Mieux vaut ne pas y écrire d'informations personnelles.",
        "La page n'utilise ni cookie, ni mesure d'audience.",
      ],
      contact: "Une question sur vos données ? Écrire à Florian",
      close: "Fermer",
    },
    verify: "Vérifier",
    code: "code",
    restart: "Recommencer",
    enlarge: "Agrandir la conversation",
    menu: "Menu",
    retry: "Réessayer",
    over: "On a bien discuté ! Cette conversation est arrivée au bout. Le vrai Florian peut prendre la suite.",
    failures: {
      network: "Je n'ai pas réussi à répondre. Un nouvel essai dans un instant devrait suffire.",
      daily_limit:
        "J'ai beaucoup parlé aujourd'hui. Jusqu'à demain, je ne réponds plus qu'aux questions proposées. Pour le reste, le bouton Contact mène au vrai Florian.",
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
    lead: "I'm Florian Palvadeau, a full‑stack developer. Here, my AI answers for me, from what I have told it.",
    desk: "Objects on the desk",
    objects: {
      monitor: { label: "My work", question: "What do you do at JCDecaux?" },
      medal: { label: "Overbound", question: "What is Overbound?" },
      certificates: { label: "Certifications", question: "What certifications do you have?" },
    },
    pick: "Suggested questions",
    next: "What next?",
    question: "Type a question",
    send: "Send",
    you: "You:",
    ai: "AI",
    typing: "Writing an answer…",
    credits: { title: "Credits", view: "Photo of Geneva", changed: "cropped and modified", furniture: "Furniture:" },
    note: "An AI answers and can be wrong.",
    privacy: {
      title: "Privacy",
      text: [
        "This page is a personal project of Florian Palvadeau, who is responsible for it.",
        "The conversation is kept while you talk, in a temporary database. It is deleted after 30 minutes without activity, or at once with \"Start again\". It is neither archived nor read. Your IP address is kept there for 10 minutes, only to limit abuse.",
        "The suggested questions have an answer that is already written. Any other question may be sent, with the conversation so far, to a language model on Amazon Bedrock, in the European Union. It is better not to type personal information.",
        "The page uses no cookies and no audience measurement.",
      ],
      contact: "A question about your data? Write to Florian",
      close: "Close",
    },
    verify: "Verify",
    code: "code",
    restart: "Start again",
    enlarge: "Enlarge the conversation",
    menu: "Menu",
    retry: "Try again",
    over: "That was a good talk! This conversation has reached its end. The real Florian can take it from here.",
    failures: {
      network: "I couldn't answer. Trying again in a moment should be enough.",
      daily_limit:
        "I've talked a lot today. Until tomorrow, I only answer the suggested questions. For anything else, write to the real Florian.",
    },
  },
} as const satisfies Record<Lang, unknown>;

export const isLang = (value: string): value is Lang => Object.hasOwn(TEXT, value);
