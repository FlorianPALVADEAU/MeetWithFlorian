import asyncio
import json
import os
import time
import uuid
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from . import knowledge
from .answer import answer, cite
from .knowledge import Lang
from .model import build_model, said
from .suggestions import find, following, suggest

SESSION_TTL = 30 * 60
MAX_SESSIONS = 200
MAX_MESSAGES = 20
DAILY_CAP = int(os.getenv("DAILY_MESSAGE_CAP", "200"))  # bounds Bedrock spend


class NewConversation(BaseModel):
    lang: Lang = "fr"


class Message(BaseModel):
    lang: Lang | None = None  # the interface language may change during a session
    text: str = Field(min_length=1, max_length=500)


@asynccontextmanager
async def lifespan(_: FastAPI):
    """Loads the search model before the first question needs it, and forgets old conversations on time."""
    async def forget():
        while True:
            await asyncio.sleep(60)
            purge()

    tasks = [asyncio.create_task(asyncio.to_thread(knowledge.embed, ["warm up"], "query")), asyncio.create_task(forget())]
    yield
    for task in tasks:
        task.cancel()


app = FastAPI(title="Meet Florian API", lifespan=lifespan)
model = build_model()
sessions: dict[str, dict] = {}  # memory only: raw conversations are never persisted
usage = {"day": None, "count": 0}


def purge():
    now = time.monotonic()
    for key in [k for k, v in list(sessions.items()) if now - v["seen"] > SESSION_TTL]:
        sessions.pop(key, None)


@app.get("/suggestions")
def suggestions(lang: Lang = "fr", conversation: str | None = None):
    """The first questions, or the next ones of a conversation (the visitor changed the language of the page)."""
    session = sessions.get(conversation)
    return suggest(lang, said(session["history"]), session["topic"]) if session else suggest(lang)


@app.post("/conversations", status_code=201)
def create(body: NewConversation):
    purge()
    if len(sessions) >= MAX_SESSIONS:
        raise HTTPException(429, "Too many sessions")
    key = uuid.uuid4().hex
    sessions[key] = {"lang": body.lang, "history": [], "topic": None, "count": 0, "seen": time.monotonic()}
    return {"id": key}


@app.post("/conversations/{key}/messages")
def send(key: str, body: Message):
    purge()
    session = sessions.get(key)
    if session is None:
        raise HTTPException(404, "Unknown conversation")
    today = time.strftime("%Y-%m-%d")
    if usage["day"] != today:
        usage.update(day=today, count=0)
    lang = body.lang or session["lang"]
    before = said(session["history"])
    ready = following(body.text, lang, session["topic"], before) or find(body.text, lang)
    if session["count"] >= MAX_MESSAGES:
        raise HTTPException(429, "session_limit")
    if not ready and usage["count"] >= DAILY_CAP:  # approved answers cost nothing, so they always work
        raise HTTPException(429, "daily_limit")
    session["count"] += 1
    session["seen"] = time.monotonic()

    # Events are sent only once the references are validated.
    if ready:
        entry, spoken = ready
        cited = [knowledge.document(entry["topic"])] if "topic" in entry else []
        events = cite(entry[f"{spoken}_answer"], spoken, cited)
    else:
        usage["count"] += 1
        events = answer(body.text, lang, knowledge.search, model, session["history"])
    session["history"] += [
        {"role": "user", "content": [{"text": body.text}]},
        {"role": "assistant", "content": [{"text": events[0]["text"]}]},
    ]
    session["topic"] = next((e["items"][0]["id"] for e in events if e["type"] == "sources"), session["topic"])
    more = session["count"] < MAX_MESSAGES  # at the limit, an empty list removes the buttons
    items = suggest(events[0]["lang"], said(session["history"]), session["topic"]) if more else []
    events.append({"type": "suggestions", "items": items})
    return StreamingResponse((json.dumps(e) + "\n" for e in events), media_type="application/x-ndjson")


@app.get("/sources/{source_id}")
def source(source_id: str):
    found = knowledge.document(source_id)
    if found is None:
        raise HTTPException(404, "Unknown source")
    return {"id": found.id, "title": found.title, "body": found.passage, "link": found.link}


@app.delete("/conversations/{key}", status_code=204)
def delete(key: str):
    sessions.pop(key, None)
