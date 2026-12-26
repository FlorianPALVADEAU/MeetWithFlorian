"""Checks on the text the model wrote, sentence by sentence, before a visitor sees it.

A cited source proves nothing about a sentence, and a prompt is only a request. These rules do not depend on the model:
a number, an address or a link comes from a cited sheet, the AI never passes for Florian, and nothing is said twice."""

import re

# English for the sheets, French for the approved answers: the model may write "3 semaines" for "three weeks".
WORDS = {word: str(value) for value, words in enumerate((
    "zero zéro", "one un une first premier première", "two deux second seconde deuxième", "three trois third troisième",
    "four quatre", "five cinq", "six", "seven sept", "eight huit", "nine neuf", "ten dix", "eleven onze",
    "twelve douze")) for word in words.split()} | {"fifteen": "15", "quinze": "15", "quinzaine": "15", "twenty": "20",
                                                   "vingt": "20", "thirty": "30", "trente": "30"}
NUMBER = re.compile(r"\d{1,3}(?:[ \u00a0\u202f.,]\d{3})+(?!\d)|\d+")
ADDRESS = re.compile(r"[\w.+-]+@[\w-]+\.\w+|https?://\S+|\b(?:[\w-]+\.)+(?:ch|com|fr|io|dev|org|net|app)\b(?:/\S*)?",
                     re.I)
# "I am Florian", "I am a human", "I am not a bot". "I am Florian's AI" and "I am not Florian" are true, so they stay.
MACHINE = r"(ai|ia|bot|robot|chatbot|machine|program|programme|intelligence artificielle)\b"
HUMAN = re.compile(
    r"\bje (suis|m'appelle) ((bien|vraiment|toujours|un|une|le|être|vrai) )*"
    r"(humaine?|florian|vraie personne|personne réelle)\b"
    r"|\bmoi,? c'est florian\b|\bvrai florian qui (vous |te )?parle\b"
    r"|\bje ne suis pas (une? )?" + MACHINE +
    r"|\b(i'm|i am|my name is|this is) ((really|actually|a|the|real) )*(human|person|florian)\b(?!'s)"
    r"|\b(i'm|i am) not (an? )?" + MACHINE, re.I)
RUN = 5  # words in a row that make two sentences alike


def numbers(text: str) -> set[str]:
    return {re.sub(r"\D", "", n) for n in NUMBER.findall(text)}


def known(texts: list[str]) -> tuple[set[str], str]:
    """What a sentence may state: every number and every address written in these texts."""
    joined = "\n".join(texts).lower()
    return numbers(joined) | {WORDS[w] for w in re.findall(r"[a-zà-ÿ]+", joined) if w in WORDS}, joined


def _filter(text: str, keep) -> str:
    """The text without the sentences, or the list items, that `keep` refuses."""
    lines = []
    for line in text.splitlines():
        parts = [line] if re.match(r"\s*([-*•]|\d+[.)])\s", line) else re.split(r"(?<=[.!?…])\s+", line)
        lines.append(" ".join(p for p in parts if keep(re.sub(r"^\s*\d+[.)]\s", "", p))))
    return "\n".join(line for line in lines if line.strip()).strip()


def claims_human(text: str) -> bool:
    return bool(HUMAN.search(text.replace("’", "'")))


def supported(text: str, facts: tuple[set[str], str]) -> str:
    """The text without the sentences that state an unknown number or address, or that claim to be a human or Florian."""
    allowed, source = facts
    return _filter(text, lambda s: numbers(s) <= allowed and not claims_human(s)
                   and all(a.lower().rstrip(".,;:)") in source for a in ADDRESS.findall(s)))


def _runs(text: str) -> set[tuple[str, ...]]:
    words = re.findall(r"\w+", text.lower())
    return {tuple(words[i:i + RUN]) for i in range(len(words) - RUN + 1)}


def copied(text: str, other: str) -> bool:
    """Is most of the text taken from the other one?"""
    runs = _runs(text)
    return len(runs & _runs(other)) > 0.6 * len(runs)


def fresh(text: str, said: list[str]) -> str:
    """The text without the sentences already said in this conversation."""
    before = "\n".join(said)
    return _filter(text, lambda s: not copied(s, before))
