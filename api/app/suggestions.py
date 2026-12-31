"""Ready-made questions and their approved answers: a visitor can hold the whole conversation by clicking.

They live in knowledge/answers.yaml: written by hand and served word for word, without calling the model."""

import re
from functools import lru_cache

import yaml

from .knowledge import KNOWLEDGE_DIR, Lang

COUNT = 3
INTERESTED = 3  # answers read
FILE = KNOWLEDGE_DIR / "answers.yaml"
# Ways to say "tell me more", or only to nod, without any subject of their own.
MORE: dict[Lang, set[str]] = {
    "fr": {"tu peux développer", "peux tu développer", "vous pouvez développer", "pouvez vous développer", "développe",
           "dis m en plus", "dites m en plus", "raconte", "racontez", "raconte moi", "continue", "continuez", "vas y",
           "allez y", "après", "ensuite", "plus de détails", "c est à dire", "en savoir plus", "ok", "d accord",
           "je vois", "intéressant", "très intéressant", "cool", "super", "top"},
    "en": {"tell me more", "can you tell me more", "can you elaborate", "elaborate", "go on", "continue", "then",
           "and then", "more details", "keep going", "ok", "okay", "i see", "interesting", "very interesting", "cool",
           "great", "nice"},
}

# "I'm Julie, I'm hiring a developer for a bank": no question, so the model would recite a sheet, or claim to look for a
# job in a bank. The approved answer to HIRING replies instead.
HIRING = "Je recrute un développeur"
ROLE = r"(develop|dévelop|dev\b|full.?stack|ingénieur|engineer|profil|candidat)"
RECRUITER = re.compile(
    rf"\b(je|on|nous) (recrut(e|ons)\b|(cherch|recherch|embauch)(e|ons)\b.{{0,30}}{ROLE})"
    rf"|\b(i|we)( am|'m| are|'re)? (hire|hiring|recruit(ing)?\b|(looking for|need|seeking)\b.{{0,30}}{ROLE})", re.I)

# Asked about pay in other words, a small model recites his start date instead.
PAY = "Quelles sont tes prétentions salariales ?"
SALARY = re.compile(r"\b(salaires?|salariales?|rémunérations?)\b|\b(salary|salaries|compensation|remuneration)\b", re.I)


@lru_cache(maxsize=1)
def _load(_modified: int) -> list[dict]:
    return yaml.safe_load(FILE.read_text(encoding="utf-8"))


def ready() -> list[dict]:
    """The approved questions and answers, in priority order. Read again when the file changes."""
    return _load(FILE.stat().st_mtime_ns)


def _key(text: str) -> str:
    """Case, punctuation and a leading "and" do not make another question."""
    return re.sub(r"^(et|and|ok|alors|sinon) (?=\w)", "", re.sub(r"\W+", " ", text.lower()).strip())


def wordings(entry: dict, lang: Lang) -> list[str]:
    return [entry[lang], *entry.get(f"{lang}_also", [])]


def find(text: str, lang: Lang = "fr") -> tuple[dict, Lang] | None:
    """The approved entry for this question, whatever its case and punctuation, and its language.

    `lang` settles the wordings that exist in both languages ("Ok")."""
    exact = next(((q, code) for code in (lang, *MORE) for q in ready()
                  if _key(text) in map(_key, wordings(q, code))), None)
    if exact:
        return exact
    pay = SALARY.search(text)
    close = pay or ("?" not in text and RECRUITER.search(text.replace("’", "'")))
    return (find(PAY if pay else HIRING)[0], "fr" if close[1] else "en") if close else None


def unsaid(said: list[str], topic: str | None = None) -> list[dict]:
    """The approved entries whose answer was not given yet in this conversation, on one topic or on all of them."""
    return [q for q in ready() if "topic" in q and topic in (None, q["topic"])
            and not {q["fr_answer"], q["en_answer"]} & set(said)]


def following(text: str, lang: Lang, topic: str | None, said: list[str]) -> tuple[dict, Lang] | None:
    """The next approved answer on the current topic, when the visitor only asks for more."""
    spoken = next((code for code in (lang, *MORE) if _key(text) in MORE[code]), None)
    left = unsaid(said, topic) if spoken and topic else []
    return (left[0], spoken) if left else None


def suggest(lang: Lang, said: list[str] = [], topic: str | None = None) -> list[str]:
    """Up to COUNT questions not answered yet: two on the current topic, then other topics for variety.

    A visitor who has read several answers is interested: the last question becomes the way to contact Florian."""
    left = unsaid(said)
    contact = [q for q in left if q["topic"] == "contact"][:len(said) >= INTERESTED]
    left = [q for q in left if q not in contact]
    picked = [q for q in left if q["topic"] == topic][:COUNT - 1]
    for q in left:
        if len(picked) < COUNT and q["topic"] not in {topic, *(p["topic"] for p in picked)}:
            picked.append(q)
    picked += [q for q in left if q not in picked][:COUNT - len(picked)]  # few topics left: repeat one
    return [q[lang] for q in picked[:COUNT - len(contact)] + contact]
