import json
import logging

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


def answer(question: str, lang: Lang, search: Search, model: Model, history: list[dict]) -> list[dict]:
    found = search(question)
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
