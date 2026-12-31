"""The sheets Florian's AI knows, and their ranking. Adding knowledge = adding a markdown file.

knowledge/<source id>.md is the public allowlist: nothing else is ever read. It is written in English only; the
language model translates its answer.
"""
import math
import re
import unicodedata
from collections import Counter
from dataclasses import dataclass, replace
from functools import cache
from pathlib import Path
from typing import Literal

import yaml

Lang = Literal["fr", "en"]

KNOWLEDGE_DIR = Path(__file__).parents[1] / "knowledge"

STEM = 7  # letters: "certifications" and "certified" become one word, in French and in English
ASKED = 2  # a word of a question counts twice: it is how visitors ask, the sheet is only how it is told
SATURATION, LENGTH = 1.5, 0.5  # the usual k1 and b of BM25
# Too common to tell a subject.
COMMON = set(
    "le la les l d des du de un une et est es il elle tu je j m t s c n qu son sa ses ton ta tes mon ma mes quel quelle "
    "quels quelles ou quand comment pourquoi qui que quoi chez avec pour pas sur dans ce cette on a as ai au aux en y se "
    "si plus par vous votre vos nous the an and is are he she you your his her i my me we our what which where when who "
    "how why does do did can could would have has had was were at in for with of about to it its this that they their any "
    "from by be or not".split())


@dataclass(frozen=True)
class Source:
    id: str
    title: str
    passage: str
    scene: str | None = None
    link: str | None = None  # public proof shown next to the answer
    title_fr: str | None = None
    score: float = 1.0
    words: str = ""  # what visitors say about it, in both languages, when the sheet uses other words


def read(path: Path) -> Source:
    _, front, body = path.read_text(encoding="utf-8").split("---", 2)
    return Source(id=path.stem, passage=body.strip(), **yaml.safe_load(front))


@cache
def sheets() -> dict[str, Source]:
    return {path.stem: read(path) for path in sorted(KNOWLEDGE_DIR.glob("*.md"))}


def _words(text: str) -> list[str]:
    plain = "".join(c for c in unicodedata.normalize("NFD", text.lower()) if not unicodedata.combining(c))
    return [word[:STEM] for word in re.findall(r"[a-z0-9]+", plain) if word not in COMMON]


@cache
def _index() -> dict[str, Counter]:
    """The words of each subject. The approved questions and answers bring the French that the sheets do not have."""
    from .suggestions import ready, wordings

    index = {}
    for sheet in sheets().values():
        entries = [e for e in ready() if e.get("topic") == sheet.id]
        asked = [sheet.words, *(w for e in entries for lang in ("fr", "en") for w in wordings(e, lang))]
        told = [sheet.title, sheet.title_fr or "", sheet.passage, *(e[f"{k}_answer"] for e in entries for k in ("fr", "en"))]
        index[sheet.id] = Counter(_words(" ".join(told)) + ASKED * _words(" ".join(asked)))
    return index


def search(question: str) -> list[Source]:
    """Every sheet, the closest to the question first. The best score is 1; without a word in common, all are 0.

    Nothing is filtered out: all the sheets together are about 4,500 tokens, and a missing sheet makes the model say
    "I don't know". Limit the list when they no longer fit in a prompt.
    """
    index = _index()
    average = sum(words.total() for words in index.values()) / len(index)
    scores = dict.fromkeys(index, 0.0)
    for word in set(_words(question)):
        holders = [key for key in index if index[key][word]]
        rarity = math.log(1 + (len(index) - len(holders) + 0.5) / (len(holders) + 0.5))
        for key in holders:
            count, size = index[key][word], index[key].total() / average
            scores[key] += rarity * count * (SATURATION + 1) / (count + SATURATION * (1 - LENGTH + LENGTH * size))
    best = max(scores.values()) or 1
    return sorted((replace(sheets()[key], score=score / best) for key, score in scores.items()),
                  key=lambda sheet: sheet.score, reverse=True)
