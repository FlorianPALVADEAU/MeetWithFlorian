import json
import os
import time
import uuid

from fastapi import FastAPI, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from . import knowledge
from .answer import Lang, answer
from .model import build_model

SESSION_TTL = 30 * 60
MAX_SESSIONS = 200
MAX_MESSAGES = 20
DAILY_CAP = int(os.getenv("DAILY_MESSAGE_CAP", "200"))  # bounds Bedrock spend


class NewConversation(BaseModel):
    lang: Lang = "fr"


class Message(BaseModel):
    lang: Lang | None = None  # the interface language may change during a session
    text: str = Field(min_length=1, max_length=500)


app = FastAPI(title="Meet Florian API")
model = build_model()
sessions: dict[str, dict] = {}  # memory only: raw conversations are never persisted
usage = {"day": None, "count": 0}


def purge():
    now = time.monotonic()
    for key in [k for k, v in sessions.items() if now - v["seen"] > SESSION_TTL]:
        del sessions[key]


@app.post("/conversations", status_code=201)
def create(body: NewConversation):
    purge()
    if len(sessions) >= MAX_SESSIONS:
        raise HTTPException(429, "Too many sessions")
    key = uuid.uuid4().hex
    sessions[key] = {"lang": body.lang, "history": [], "count": 0, "seen": time.monotonic()}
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
    if session["count"] >= MAX_MESSAGES or usage["count"] >= DAILY_CAP:
        raise HTTPException(429, "Message limit reached")
    session["count"] += 1
    usage["count"] += 1
    session["seen"] = time.monotonic()

    # Events are sent only once the references are validated.
    events = answer(body.text, body.lang or session["lang"], knowledge.search, model, session["history"][-4:])
    session["history"] += [
        {"role": "user", "content": [{"text": body.text}]},
        {"role": "assistant", "content": [{"text": events[0]["text"]}]},
    ]
    return StreamingResponse((json.dumps(e) + "\n" for e in events), media_type="application/x-ndjson")


@app.get("/sources/{source_id}")
def source(source_id: str):
    found = knowledge.document(source_id)
    if found is None:
        raise HTTPException(404, "Unknown source")
    return found


@app.delete("/conversations/{key}", status_code=204)
def delete(key: str):
    sessions.pop(key, None)
