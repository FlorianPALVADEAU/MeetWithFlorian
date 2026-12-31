"""Ingestion and retrieval. Adding knowledge = adding a markdown file, then re-running ingestion.

knowledge/<source id>.md is the public allowlist: nothing else is ever indexed. It is written in English only;
the embedding model matches questions in other languages and the language model translates its answer.
"""
import hashlib
import os
import re
from dataclasses import dataclass
from functools import cache
from pathlib import Path
from threading import Lock
from typing import Literal

import psycopg
import yaml

Lang = Literal["fr", "en"]

KNOWLEDGE_DIR = Path(__file__).parents[2] / "knowledge"
DATABASE_URL = os.getenv("DATABASE_URL", "postgresql://meet@127.0.0.1:5544/meet")
# Retrieval-trained multilingual model: French questions find English sheets (MiniLM paraphrase model did not).
# Local, free, ~2.2 GB on first download. Changing it needs a re-index: see README.
EMBEDDING_MODEL = "intfloat/multilingual-e5-large"
EMBEDDING_DIM = 1024

SCHEMA = f"""
CREATE EXTENSION IF NOT EXISTS vector;
CREATE TABLE IF NOT EXISTS documents (
    source_id text PRIMARY KEY, title text NOT NULL, body text NOT NULL,
    scene text, link text, hash text NOT NULL);
ALTER TABLE documents ADD COLUMN IF NOT EXISTS title_fr text;
CREATE TABLE IF NOT EXISTS chunks (
    source_id text REFERENCES documents ON DELETE CASCADE, content text NOT NULL,
    embedding vector({EMBEDDING_DIM}) NOT NULL);
"""


@dataclass(frozen=True)
class Source:
    id: str
    title: str
    passage: str
    scene: str | None = None
    link: str | None = None  # public proof shown next to the answer
    title_fr: str | None = None
    score: float = 1.0


# By default the model goes to the temporary folder, which macOS empties: 2.2 GB to download again.
MODEL_DIR = os.getenv("FASTEMBED_CACHE_PATH") or str(Path.home() / ".cache/fastembed")
_loading = Lock()


@cache
def _load_embedder():
    from fastembed import TextEmbedding

    return TextEmbedding(EMBEDDING_MODEL, cache_dir=MODEL_DIR)


def _embedder():
    with _loading:  # questions that arrive together must not each load it
        return _load_embedder()


def embed(texts: list[str], role: str) -> list[str]:
    """Vectors in pgvector's text format. e5 models expect a `query: ` or `passage: ` prefix."""
    prefix = "query: " if role == "query" else "passage: "
    return [str(v.tolist()) for v in _embedder().embed([prefix + t for t in texts])]


def split(title: str, body: str) -> list[str]:
    """One chunk per `##` section, each prefixed by the document title to keep its context."""
    return [f"{title}\n{part.strip()}" for part in re.split(r"(?m)^(?=## )", body) if part.strip()]


def read(path: Path) -> dict:
    _, front, body = path.read_text(encoding="utf-8").split("---", 2)
    meta = yaml.safe_load(front)
    return {
        "source_id": path.stem, "title": meta["title"], "body": body.strip(),
        "scene": meta.get("scene"), "link": meta.get("link"), "title_fr": meta.get("title_fr"),
        "hash": hashlib.sha256(path.read_bytes() + EMBEDDING_MODEL.encode()).hexdigest(),
    }


def ingest(url: str = DATABASE_URL, directory: Path = KNOWLEDGE_DIR) -> dict[str, int]:
    """Idempotent sync: embeds only new or changed files, removes deleted ones. One transaction."""
    docs = {d["source_id"]: d for d in map(read, sorted(directory.glob("*.md")))}
    with psycopg.connect(url) as db:
        db.execute(SCHEMA)
        known = dict(db.execute("SELECT source_id, hash FROM documents").fetchall())
        changed = [d for key, d in docs.items() if known.get(key) != d["hash"]]
        removed = [key for key in known if key not in docs]
        for key in removed + [d["source_id"] for d in changed]:
            db.execute("DELETE FROM documents WHERE source_id = %s", (key,))
        for d in changed:
            db.execute(
                "INSERT INTO documents (source_id, title, title_fr, body, scene, link, hash) VALUES"
                " (%(source_id)s, %(title)s, %(title_fr)s, %(body)s, %(scene)s, %(link)s, %(hash)s)", d)
            parts = split(d["title"], d["body"])
            for content, vector in zip(parts, embed(parts, "passage")):
                db.execute("INSERT INTO chunks VALUES (%s, %s, %s::vector)",
                           (d["source_id"], content, vector))
    return {"indexed": len(changed), "removed": len(removed), "unchanged": len(docs) - len(changed)}


def search(question: str, url: str = DATABASE_URL) -> list[Source]:
    """Every source, the closest to the question first, whatever its language.

    Nothing is filtered out: all the sheets together are about 4,500 tokens, and a missing sheet makes the model say
    "I don't know". Limit the list when they no longer fit in a prompt.
    """
    vector = embed([question], "query")[0]
    with psycopg.connect(url) as db:
        rows = db.execute(
            """SELECT c.source_id, d.title, string_agg(c.content, E'\n' ORDER BY c.embedding <=> %(v)s::vector),
                      d.scene, d.link, d.title_fr, max(1 - (c.embedding <=> %(v)s::vector)) AS score
               FROM chunks c JOIN documents d USING (source_id)
               GROUP BY c.source_id, d.source_id ORDER BY score DESC""", {"v": vector}).fetchall()
    return [Source(*row) for row in rows]


def document(source_id: str, url: str = DATABASE_URL) -> Source | None:
    with psycopg.connect(url) as db:
        row = db.execute("SELECT source_id, title, body, scene, link, title_fr FROM documents WHERE source_id = %s",
                         (source_id,)).fetchone()
    return row and Source(*row)


if __name__ == "__main__":
    print(ingest())
