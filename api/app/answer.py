import json
import logging
import re
import time
from typing import Callable

from .checks import claims_human, copied, fresh, known, numbers, supported
from .knowledge import Lang, Source
from .model import INVALID, LANGUAGE, REPEATS, VOICE, Model, said
from .suggestions import unsaid

Search = Callable[[str], list[Source]]
TARGETS = {"medal", "monitor", "certificates"}
PATIENCE = 5  # seconds: after that, no second try
SHOWN = 3  # sources under an answer: with more, nobody checks any
CONTEXT = 0.5  # weight of the previous exchange when it ranks the sheets
LIMITS = "adequation"  # the sheet for "do you fit?" and "what do you lack?"
SHORT = 30  # words: a figure asked again may be said again
SMALL_TALK = 45  # words: a longer reply tells facts
# "I don't have any information about the weather", "I cannot answer that": a refusal, in the words of a machine.
NOTHING = re.compile(
    r"\W*((i'm |je suis )?(sorry|désolée?)\W+(but |mais )?)?"
    r"((i (don't|do not) have|i have no|je n'ai pas) (any |specific |d'|de |cette |l')*informations?\b"
    r"|(i (can't|cannot)|je ne peux pas) (answer|répondre)\b)", re.I)

# A question about "him" pulls the answer into the third person.
ABOUT_HIM = re.compile(r"\b(il|he|his|him|florian)\b", re.I)
FIRST_PERSON = re.compile(r"\b(je|j'|j’|moi|mon|ma|mes|i|i'm|my|me)\b|\bj['’]", re.I)

log = logging.getLogger(__name__)

# Several wordings: two refusals in the same conversation must not sound like a recording.
UNSUPPORTED = {
    "fr": ["Là-dessus, je n'ai rien dans mes notes, et je préfère ne pas inventer. Le mieux, c'est de poser la question "
           "à Florian directement, avec le bouton Contact.",
           "Bonne question, mais je n'ai pas la réponse. Florian, lui, l'aura : le bouton Contact mène droit à lui.",
           "Ça, je ne le sais pas. Je peux parler du parcours de Florian, de ses projets et de sa façon de travailler. "
           "Pour le reste, il y a le formulaire de contact."],
    "en": ["I have nothing on that in my notes, and I'd rather not make it up. The best way is to ask Florian directly, "
           "with the Contact button.",
           "Good question, but I don't have the answer. Florian will: the Contact button goes straight to him.",
           "That one I don't know. I can talk about Florian's background, his projects and the way he works. For "
           "anything else, there's the contact form."],
}
# The model had nothing new to say, twice: better to admit it than to tell the same story again.
REPEATED = {
    "fr": ["Là-dessus, j'ai déjà dit l'essentiel. Les questions juste en dessous ouvrent d'autres sujets, et le vrai "
           "Florian ira plus loin que moi : le bouton Contact est là pour ça.",
           "Je tournerais en rond si je continuais sur ce sujet. On en prend un autre ?"],
    "en": ["That's the essential part. The questions just below open other subjects, and the real Florian can go "
           "further than me: that's what the Contact button is for.",
           "I'd be going round in circles if I went on with this one. Shall we take another subject?"],
}
UNAVAILABLE = {
    "fr": ["Je n'arrive pas à répondre pour l'instant. Les questions proposées marchent toujours, et le bouton Contact "
           "aussi."],
    "en": ["I can't answer right now. The suggested questions still work, and so does the Contact button."],
}

# Only FR and EN are supported, so frequent function words are enough, and the result is deterministic.
# Words that exist in both languages (a, me, on, as) are left out.
FRENCH = set("le la les des du de un une et est il elle tu je son sa ses ton ta tes quel quelle quels quelles où quand "
             "comment combien pourquoi qui que quoi chez avec pour pas sur dans ce cette parle peux peut vous votre vos "
             "êtes avez parlez pouvez merci bonjour bonsoir salut".split())
ENGLISH = set("the an and is are he she you your his her what which where when who how why does do did can could have "
              "has at in for with of about tell my was hi hello hey thanks thank bye".split())


def question_language(question: str, default: Lang) -> Lang:
    """The answer follows the question, whatever the interface language. `default` breaks ties ("CKAD ?")."""
    words = re.findall(r"[a-zà-ÿ]+", question.lower())
    french = sum(w in FRENCH for w in words) + bool(re.search(r"[éèêàùçîô]", question.lower()))
    english = sum(w in ENGLISH for w in words)
    if french == english:
        return default
    return "fr" if french > english else "en"


def parse(raw: str, retrieved: dict[str, Source]) -> tuple[str, str, list[Source]] | None:
    """The kind of reply, its text and its sources. Facts are accepted only if every cited source was retrieved.

    `retrieved` maps lowercase ids and titles to sources. The model may cite either form."""
    try:
        data = json.loads(raw[raw.index("{"): raw.rindex("}") + 1])
        kind, text = data.get("kind", "facts"), data["answer"]
        if not isinstance(text, str):
            return None
        text = re.sub(r"(?<=[\w,])\.NET\b", " .NET", text)  # "et.NET" would pass for an address
        # A small model files good answers under the wrong kind: the text and its sources decide.
        if NOTHING.match(text.replace("’", "'")):
            kind = "unknown"
        elif (kind == "chat" and len(text.split()) > SMALL_TALK) or (kind == "unknown" and text and data["sources"]):
            kind = "facts"
        cited = [retrieved[str(c).strip().lower()] for c in data["sources"]] if kind == "facts" else []
        return (kind, text, list(dict.fromkeys(cited))[:SHOWN]) if cited or kind != "facts" else None
    except (ValueError, KeyError, TypeError):
        return None


def retrieve(question: str, search: Search, history: list[dict]) -> list[Source]:
    """A follow-up ("and what did you do there?") names no subject: also rank with the previous exchange."""
    found = search(question)
    if not history:
        return found
    exchange = "\n".join(m["content"][0]["text"][:300] for m in history[-2:])
    context = {s.id: s.score for s in search(exchange)}
    return sorted(found, key=lambda s: s.score + CONTEXT * context[s.id], reverse=True)


def cite(text: str, lang: Lang, cited: list[Source]) -> list[dict]:
    """The events of one answer. Titles, links and scene target come from the sheets, never from model output."""
    events = [{"type": "answer", "text": text, "lang": lang}]
    if cited:
        events.append({"type": "sources", "items": [
            {"id": s.id, "title": lang == "fr" and s.title_fr or s.title, "link": s.link} for s in cited]})
        if cited[0].scene in TARGETS:
            events.append({"type": "show_evidence", "sourceId": cited[0].id, "target": cited[0].scene})
    return events


def answer(question: str, lang: Lang, search: Search, model: Model, history: list[dict]) -> list[dict]:
    lang = question_language(question, lang)
    before = said(history)
    found = retrieve(question, search, history)
    # Sent with every question, the sheet about his limits makes the model apologise when nobody asked.
    found = [s for i, s in enumerate(found) if s.id != LIMITS or (s.score and i < 2 and "?" in question)]
    keys = {s.id: s for s in found} | {s.title.lower(): s for s in found}
    note, texts, started = "", UNSUPPORTED, time.monotonic()
    for attempt in range(2 if found else 0):
        if attempt and time.monotonic() - started > PATIENCE:
            break
        try:
            reply = parse(model.answer(question, lang, found, history, note), keys)
        except Exception:
            log.exception("model call failed")
            texts = UNAVAILABLE
            continue
        note, texts = INVALID, REPEATED if texts is REPEATED else UNSUPPORTED
        if reply is None:
            continue
        kind, text, cited = reply
        if kind == "unknown":
            break
        if claims_human(text):  # said again without that sentence, or replaced by what it is
            texts = {lang: [unsaid([], "assistant")[0][f"{lang}_answer"]]}
        if question_language(text, lang) != lang:
            note = LANGUAGE
            continue
        if ABOUT_HIM.search(question) and ABOUT_HIM.search(text) and not FIRST_PERSON.search(text):
            note = VOICE
            continue
        # Not the visitor's own words: "do you have 10 years of experience?" must not make 10 a fact.
        text = supported(text, known([*(s.passage for s in cited), *before]))
        left = unsaid(before) if kind == "facts" else []
        approved = "\n".join(entry[f"{lang}_answer"] for entry in left)
        for entry in left:
            exact = entry[f"{lang}_answer"]
            # A small model copies with typos, or two answers at once. What it adds of its own must stay.
            if copied(text, exact) or (copied(exact, text) and copied(text, approved)):
                text, cited = exact, [keys.get(entry["topic"], cited[0])]
                break
        new = text if kind == "chat" else fresh(text, before)
        if new and len(new.split()) >= len(text.split()) / 2:  # less than half left: the rest no longer makes sense
            return cite(new, lang, cited)
        if text:
            if attempt and numbers(text) and len(text.split()) <= SHORT:
                return cite(text, lang, cited)
            note, texts = REPEATS, REPEATED
    return cite(next((t for t in texts[lang] if t not in before), texts[lang][0]), lang, [])
