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

import psycopg
import yaml

KNOWLEDGE_DIR = Path(__file__).parents[2] / "knowledge"
DATABASE_URL = os.getenv("DATABASE_URL", "postgresql://meet@127.0.0.1:5544/meet")
# Retrieval-trained multilingual model: French questions find English sheets (MiniLM paraphrase model did not).
# Local, free, ~2.2 GB on first download. Changing it needs a re-index: see README.
EMBEDDING_MODEL = "intfloat/multilingual-e5-large"
EMBEDDING_DIM = 1024
# e5 cosines are compressed (off-topic ~0.7, on-topic ~0.8): this floor drops only the worst noise.
MIN_SCORE = float(os.getenv("MIN_SCORE", "0.6"))

SCHEMA = f"""
CREATE EXTENSION IF NOT EXISTS vector;
CREATE TABLE IF NOT EXISTS documents (
    source_id text PRIMARY KEY, title text NOT NULL, body text NOT NULL,
    scene text, link text, hash text NOT NULL);
CREATE TABLE IF NOT EXISTS chunks (
    source_id text REFERENCES documents ON DELETE CASCADE, content text NOT NULL,
    embedding vector({EMBEDDING_DIM}) NOT NULL);
"""


@dataclass(frozen=True)
class Source:
    id: str
    title: str
    passage: str
    scene: str | None
    score: float


@cache
def _embedder():
    from fastembed import TextEmbedding

    return TextEmbedding(EMBEDDING_MODEL)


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
        "scene": meta.get("scene"), "link": meta.get("link", "https://palvadeau.ch"),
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
                "INSERT INTO documents VALUES (%(source_id)s, %(title)s, %(body)s,"
                " %(scene)s, %(link)s, %(hash)s)", d)
            parts = split(d["title"], d["body"])
            for content, vector in zip(parts, embed(parts, "passage")):
                db.execute("INSERT INTO chunks VALUES (%s, %s, %s::vector)",
                           (d["source_id"], content, vector))
    return {"indexed": len(changed), "removed": len(removed), "unchanged": len(docs) - len(changed)}


def search(question: str, url: str = DATABASE_URL, limit: int = 6) -> list[Source]:
    """Best sources, whatever the question language.

    Exact scan: the corpus is small. Add an HNSW index when it reaches thousands of chunks.
    """
    vector = embed([question], "query")[0]
    with psycopg.connect(url) as db:
        rows = db.execute(
            """SELECT c.source_id, d.title, string_agg(c.content, E'\n' ORDER BY c.embedding <=> %(v)s::vector),
                      d.scene, max(1 - (c.embedding <=> %(v)s::vector)) AS score
               FROM chunks c JOIN documents d USING (source_id)
               WHERE 1 - (c.embedding <=> %(v)s::vector) >= %(min)s
               GROUP BY c.source_id, d.title, d.scene ORDER BY score DESC LIMIT %(limit)s""",
            {"v": vector, "min": MIN_SCORE, "limit": limit}).fetchall()
    return [Source(*row) for row in rows]


def document(source_id: str, url: str = DATABASE_URL) -> dict | None:
    with psycopg.connect(url) as db:
        row = db.execute("SELECT title, body, link FROM documents WHERE source_id = %s",
                         (source_id,)).fetchone()
    return row and {"id": source_id, "title": row[0], "body": row[1], "link": row[2]}


if __name__ == "__main__":
    print(ingest())
