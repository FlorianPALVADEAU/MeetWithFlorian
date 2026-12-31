import json
import os
import secrets
import time
import uuid

from fastapi import APIRouter, Depends, FastAPI, HTTPException, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from . import knowledge
from .answer import answer, cite
from .knowledge import Lang
from .model import build_model, said
from .store import build_store, count
from .suggestions import find, following, suggest

SESSION_TTL = 30 * 60
MAX_MESSAGES = 20
DAILY_CAP = int(os.getenv("DAILY_MESSAGE_CAP", "200"))  # bounds Bedrock spend
VISITOR_CALLS, VISITOR_WINDOW = 100, 10 * 60  # one visitor must not use up what every visitor shares


class NewConversation(BaseModel):
    lang: Lang = "fr"


class Message(BaseModel):
    lang: Lang | None = None  # the interface language may change during a session
    text: str = Field(min_length=1, max_length=500)


model = build_model()
store = build_store()


def limit_visitor(request: Request):
    """The visitors of the portfolio all arrive from its server: it shows API_KEY, and says who is asking."""
    key = os.getenv("API_KEY")
    portfolio = key and secrets.compare_digest(
        request.headers.get("authorization", "").encode(), f"Bearer {key}".encode())
    # Vercel writes x-forwarded-for itself, so a visitor cannot forge it. There is none on a computer, and no limit.
    # Anyone can write x-visitor: it counts only with the key.
    address = request.headers.get("x-visitor" if portfolio else "x-forwarded-for", "").split(",")[0].strip()[:64]
    if address and count(store, f"visitor:{address}", VISITOR_WINDOW) > VISITOR_CALLS:
        raise HTTPException(429, "rate_limit")


def load(key: str | None) -> dict | None:
    saved = store.get(f"conversation:{key}") if key else None
    return json.loads(saved) if saved else None


def save(key: str, session: dict):
    store.set(f"conversation:{key}", json.dumps(session), ex=SESSION_TTL)


app = FastAPI(title="Meet Florian API")
router = APIRouter(prefix="/api")  # the page and the API share one domain


@router.get("/suggestions")
def suggestions(lang: Lang = "fr", conversation: str | None = None):
    """The first questions, or the next ones of a conversation (the visitor changed the language of the page)."""
    session = load(conversation)
    return suggest(lang, said(session["history"]), session["topic"]) if session else suggest(lang)


@router.post("/conversations", status_code=201, dependencies=[Depends(limit_visitor)])
def create(body: NewConversation):
    key = uuid.uuid4().hex
    save(key, {"lang": body.lang, "history": [], "topic": None, "count": 0})
    return {"id": key}


@router.post("/conversations/{key}/messages", dependencies=[Depends(limit_visitor)])
def send(key: str, body: Message):
    session = load(key)
    if session is None:
        raise HTTPException(404, "Unknown conversation")
    lang = body.lang or session["lang"]
    before = said(session["history"])
    ready = following(body.text, lang, session["topic"], before) or find(body.text, lang)
    if session["count"] >= MAX_MESSAGES:
        raise HTTPException(429, "session_limit")
    # Approved answers cost nothing, so they always work.
    if not ready and count(store, f"calls:{time.strftime('%Y-%m-%d')}", 24 * 3600) > DAILY_CAP:
        raise HTTPException(429, "daily_limit")
    session["count"] += 1

    # Events are sent only once the references are validated.
    if ready:
        entry, spoken = ready
        cited = [knowledge.sheets()[entry["topic"]]] if "topic" in entry else []
        events = cite(entry[f"{spoken}_answer"], spoken, cited)
    else:
        events = answer(body.text, lang, knowledge.search, model, session["history"])
    session["history"] += [
        {"role": "user", "content": [{"text": body.text}]},
        {"role": "assistant", "content": [{"text": events[0]["text"]}]},
    ]
    session["topic"] = next((e["items"][0]["id"] for e in events if e["type"] == "sources"), session["topic"])
    save(key, session)
    more = session["count"] < MAX_MESSAGES  # at the limit, an empty list removes the buttons
    items = suggest(events[0]["lang"], said(session["history"]), session["topic"]) if more else []
    events.append({"type": "suggestions", "items": items})
    return StreamingResponse((json.dumps(e) + "\n" for e in events), media_type="application/x-ndjson")


@router.get("/sources/{source_id}")
def source(source_id: str):
    """The full sheet, for the test console."""
    found = knowledge.sheets().get(source_id)
    if found is None:
        raise HTTPException(404, "Unknown source")
    return {"id": found.id, "title": found.title, "body": found.passage, "link": found.link}


@router.delete("/conversations/{key}", status_code=204)
def delete(key: str):
    store.delete(f"conversation:{key}")


app.include_router(router)
