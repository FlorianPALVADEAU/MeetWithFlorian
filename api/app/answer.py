import json
import logging
import re

from typing import Callable, Literal

from .knowledge import Source
from .model import REJECTED, Model

Lang = Literal["fr", "en"]
Search = Callable[[str], list[Source]]
TARGETS = {"medal", "monitor", "certificates"}

log = logging.getLogger(__name__)

UNSUPPORTED = {
    "fr": "Je n'ai pas de source qui confirme cela. Contactez Florian directement.",
    "en": "I have no source that confirms this. Please contact Florian directly.",
}
UNAVAILABLE = {
    "fr": "Le modèle est indisponible. Le CV et le contact direct restent accessibles.",
    "en": "The model is unavailable. The CV and direct contact remain available.",
}


# Only FR and EN are supported, so frequent function words are enough, and the result is deterministic.
# Words that exist in both languages (a, me, on, as) are left out.
FRENCH = set("le la les des du de un une et est il elle tu je son sa ses ton ta tes quel quelle quels quelles où quand "
             "comment combien pourquoi qui que quoi chez avec pour pas sur dans ce cette parle peux peut".split())
ENGLISH = set("the an and is are he she you your his her what which where when who how why does do did can could have "
              "has at in for with of about tell my was".split())


def question_language(question: str, default: Lang) -> Lang:
    """The answer follows the question, whatever the interface language. `default` breaks ties ("CKAD ?")."""
    words = re.findall(r"[a-zà-ÿ]+", question.lower())
    french = sum(w in FRENCH for w in words) + bool(re.search(r"[éèêàùçîô]", question.lower()))
    english = sum(w in ENGLISH for w in words)
    if french == english:
        return default
    return "fr" if french > english else "en"


def parse(raw: str, retrieved: dict[str, Source]) -> tuple[str, list[Source]] | None:
    """Accept an answer only if every cited source was actually retrieved.

    `retrieved` maps lowercase ids and titles to sources. The model may cite either form."""
    try:
        data = json.loads(raw[raw.index("{"): raw.rindex("}") + 1])
        text, cited = data["answer"], data["sources"]
        if not isinstance(text, str) or not cited:
            return None
        return text, list(dict.fromkeys(retrieved[str(c).strip().lower()] for c in cited))
    except (ValueError, KeyError, TypeError):
        return None


def retrieve(question: str, search: Search, history: list[dict]) -> list[Source]:
    """A follow-up ("and what did you do there?") names no subject: also search it with the previous question."""
    found = search(question)
    previous = next((m["content"][0]["text"] for m in reversed(history) if m["role"] == "user"), None)
    if previous is None:
        return found
    best = {s.id: s for s in search(f"{previous}\n{question}")}
    best.update({s.id: s for s in found if s.id not in best or s.score > best[s.id].score})
    return sorted(best.values(), key=lambda s: s.score, reverse=True)


def answer(question: str, lang: Lang, search: Search, model: Model, history: list[dict]) -> list[dict]:
    lang = question_language(question, lang)
    found = retrieve(question, search, history)
    if not found:
        return [{"type": "answer", "text": UNSUPPORTED[lang]}]
    keys = {s.id: s for s in found} | {s.title.lower(): s for s in found}
    try:
        parsed = parse(model.answer(question, lang, found, history), keys)
        if parsed is None:  # one retry, told why the first reply was refused
            parsed = parse(model.answer(question, lang, found, history, REJECTED), keys)
    except Exception:
        log.exception("model call failed")
        return [{"type": "answer", "text": UNAVAILABLE[lang]}]
    if parsed is None:
        return [{"type": "answer", "text": UNSUPPORTED[lang]}]
    text, cited = parsed
    events = [
        {"type": "answer", "text": text},
        {"type": "sources", "items": [{"id": s.id, "title": s.title} for s in cited]},
    ]
    # The scene target comes from the document, never from model output.
    if cited[0].scene in TARGETS:
        events.append({"type": "show_evidence", "sourceId": cited[0].id, "target": cited[0].scene})
    return events
