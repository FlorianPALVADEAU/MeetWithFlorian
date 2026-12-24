import json
import os
from functools import partial

import pytest
from fastapi.testclient import TestClient

from app import knowledge, main
from app.answer import UNSUPPORTED, answer
from app.model import RecordedModel

URL = os.getenv("TEST_DATABASE_URL", "postgresql://meet@127.0.0.1:5544/meet_test")
search = partial(knowledge.search, url=URL)


@pytest.fixture(scope="session", autouse=True)
def indexed():
    knowledge.ingest(URL)


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr(knowledge, "search", search)
    monkeypatch.setattr(knowledge, "document", partial(knowledge.document, url=URL))
    monkeypatch.setattr(main, "model", RecordedModel())
    monkeypatch.setattr(main, "usage", {"day": None, "count": 0})
    return TestClient(main.app)


def test_ingestion_is_incremental(tmp_path):
    doc = tmp_path / "a.md"
    doc.write_text("---\ntitle: A\n---\nun\n## Deux\ndeux\n")
    try:
        knowledge.ingest(URL, tmp_path)
        assert knowledge.ingest(URL, tmp_path) == {"indexed": 0, "removed": 0, "unchanged": 1}
        doc.unlink()
        assert knowledge.ingest(URL, tmp_path)["removed"] == 1
        assert knowledge.document("a", URL) is None
    finally:
        knowledge.ingest(URL)


@pytest.mark.parametrize("question,expected", [
    ("Parle-moi d'Overbound", {"overbound", "plateforme-overbound"}),
    ("Tu as déjà encadré une équipe ?", {"overbound"}),
    ("Quelles certifications as-tu ?", {"certifications"}),
    ("Pour quels clients as-tu travaillé chez Neurones ?", {"neurones"}),
    ("Which languages do you speak?", {"competences"}),
    ("Can you start on Monday?", {"suisse"}),
])
def test_retrieval(question, expected):
    assert expected & {s.id for s in search(question)}


def test_no_evidence():
    events = answer("Quelle est la capitale de la Mongolie ?", "fr", lambda question: [], RecordedModel(), [])
    assert events == [{"type": "answer", "text": UNSUPPORTED["fr"]}]


@pytest.mark.parametrize("raw", [
    "not json",
    '{"answer": "x", "sources": []}',
    '{"answer": "x", "sources": ["invented"]}',
])
def test_unverified_output_triggers_nothing(raw):
    class Bad:
        def answer(self, *args):
            return raw

    events = answer("Parle-moi d'Overbound", "fr", search, Bad(), [])
    assert [e["type"] for e in events] == ["answer"]


def test_conversation_flow(client):
    key = client.post("/conversations", json={"lang": "fr"}).json()["id"]
    response = client.post(f"/conversations/{key}/messages", json={"text": "Quelles certifications as-tu ?"})
    events = [json.loads(line) for line in response.text.splitlines()]
    assert [e["type"] for e in events] == ["answer", "sources", "show_evidence"]
    assert client.get(f"/sources/{events[2]['sourceId']}").status_code == 200
    assert client.delete(f"/conversations/{key}").status_code == 204
    assert client.post(f"/conversations/{key}/messages", json={"text": "a"}).status_code == 404


def test_limits(client):
    key = client.post("/conversations", json={}).json()["id"]
    assert client.post(f"/conversations/{key}/messages", json={"text": "x" * 501}).status_code == 422
    for _ in range(main.MAX_MESSAGES):
        client.post(f"/conversations/{key}/messages", json={"text": "overbound"})
    assert client.post(f"/conversations/{key}/messages", json={"text": "overbound"}).status_code == 429
