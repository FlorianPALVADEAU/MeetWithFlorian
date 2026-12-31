import json
import os
from functools import partial

import pytest
from fastapi.testclient import TestClient

from app import knowledge, main
from app.answer import REPEATED, UNAVAILABLE, UNSUPPORTED, answer, question_language
from app.checks import fresh, known, supported
from app.model import RecordedModel, request
from app.suggestions import COUNT, find, ready, suggest, unsaid, wordings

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
    ("Tu as déjà encadré une équipe ?", {"overbound", "adequation"}),
    ("Quelles certifications as-tu ?", {"certifications"}),
    ("Pour quels clients as-tu travaillé chez Neurones ?", {"neurones"}),
    ("Which languages do you speak?", {"competences"}),
    ("Can you start on Monday?", {"suisse"}),
])
def test_search_ranks_the_right_sheet_high_and_drops_none(question, expected):
    found = [s.id for s in search(question)]
    assert expected & set(found[:6])
    assert set(found) == {path.stem for path in knowledge.KNOWLEDGE_DIR.glob("*.md")}


class Scripted:
    """A model that gives these replies in turn, then the last one again."""

    def __init__(self, *replies):
        self.replies, self.calls = list(replies), 0

    def answer(self, *args):
        self.calls += 1
        reply = self.replies[min(self.calls, len(self.replies)) - 1]
        return reply if isinstance(reply, str) else json.dumps(reply)


SOURCE = knowledge.Source("overbound", "Overbound", "Overbound had 320 participants and took three weeks to set up.")
HISTORY = [{"role": "user", "content": [{"text": "Overbound ?"}]},
           {"role": "assistant", "content": [{"text": "J'ai monté cette course de zéro avec mes amis."}]}]


def reply(text, kind="facts", sources=("overbound",)):
    return {"kind": kind, "sources": list(sources), "answer": text}


def said_by(model, question="Parle-moi de la course", history=()):
    events = answer(question, "fr", lambda q: [SOURCE], model, list(history))
    return events[0]["text"], [e["type"] for e in events]


def test_no_evidence():
    events = answer("Quelle est la capitale de la Mongolie ?", "fr", lambda question: [], RecordedModel(), [])
    assert events == [{"type": "answer", "text": UNSUPPORTED["fr"][0], "lang": "fr"}]


@pytest.mark.parametrize("raw", [
    "not json",
    reply("x", sources=[]),
    reply("x", sources=["invented"]),
    reply("mot " * 60, "chat", []),  # a long story without a source
    reply("Il y avait 5000 personnes."),  # a number that is in no sheet
    reply("Écris-moi à florian@example.com"),
])
def test_unverified_output_is_never_shown(raw):
    model = Scripted(raw)
    assert said_by(model) == (UNSUPPORTED["fr"][0], ["answer"])
    assert model.calls == 2


def test_a_long_reply_with_a_source_is_not_small_talk():
    assert said_by(Scripted(reply("mot " * 60, "chat"))) == (("mot " * 60).strip(), ["answer", "sources"])


def test_an_answer_with_a_source_is_known_whatever_the_model_says():
    assert said_by(Scripted(reply("On était 320.", "unknown"))) == ("On était 320.", ["answer", "sources"])


@pytest.mark.parametrize("kind", ["facts", "unknown"])
@pytest.mark.parametrize("text", [
    "I don't have information about the weather in Geneva.", "Je suis désolé, mais je n'ai pas cette information.",
    "Je ne peux pas répondre à cette question.",
])
def test_a_refusal_in_the_words_of_a_machine_is_replaced(text, kind):
    model = Scripted(reply(text, kind))
    assert said_by(model) == (UNSUPPORTED["fr"][0], ["answer"]) and model.calls == 1


def test_a_refused_reply_gets_a_second_chance():
    text, events = said_by(Scripted("not json", reply("On était 320.")))
    assert (text, events) == ("On était 320.", ["answer", "sources"])


def test_the_visitor_cannot_plant_a_number():
    text, _ = said_by(Scripted(reply("Oui, on était 900. C'était une belle journée.")), "Vous étiez bien 900 ?")
    assert text == "C'était une belle journée."


def test_nothing_is_said_twice():
    again = "J'ai monté cette course de zéro avec mes amis."
    new = "On était 320 au départ, et la mise en place a duré trois semaines."
    assert said_by(Scripted(reply(f"{again} {new}")), history=HISTORY)[0] == new
    assert said_by(Scripted(reply(again)), history=HISTORY) == (REPEATED["fr"][0], ["answer"])


def test_refusals_change_during_a_conversation():
    history = [{"role": "assistant", "content": [{"text": UNSUPPORTED["fr"][0]}]}]
    assert said_by(Scripted(reply("", "unknown", [])), history=history)[0] == UNSUPPORTED["fr"][1]


def test_small_talk_is_answered_word_for_word_and_never_offered(client):
    key = client.post("/conversations", json={"lang": "fr"}).json()["id"]
    events = send(client, key, "Salut !")
    assert [e["type"] for e in events] == ["answer", "suggestions"] and main.usage["count"] == 0
    assert all("topic" in find(text)[0] for text in suggest("fr") + suggest("en"))


def test_small_talk_needs_no_source():
    assert said_by(Scripted(reply("Avec plaisir !", "chat", [])), "Merci !") == ("Avec plaisir !", ["answer"])


def test_a_model_failure_is_told_in_plain_words():
    class Down:
        def answer(self, *args):
            raise TimeoutError

    assert said_by(Down()) == (UNAVAILABLE["fr"][0], ["answer"])


def test_one_failed_call_is_not_the_end():
    class Shaky(Scripted):
        def answer(self, *args):
            if not self.calls:
                self.calls = 1
                raise TimeoutError
            assert args[-1] == "", "the model must not hear that a reply was refused"
            return super().answer(*args)

    assert said_by(Shaky(reply("On était 320.")))[0] == "On était 320."


@pytest.mark.parametrize("claim", [
    "C'est toujours le vrai Florian qui vous parle.", "Je suis un humain.", "Bonjour Julie, je suis Florian.",
    "Je ne suis pas un robot.", "I'm a real person.", "My name is Florian.", "I am not an AI.",
])
def test_the_ai_never_passes_for_florian(claim):
    true = "Je suis l'IA de Florian, je ne suis pas Florian. I'm Florian's AI."
    assert said_by(Scripted(reply(f"{claim} {true}", "chat", [])))[0] == true
    assert said_by(Scripted(reply(claim, "chat", [])))[0].startswith("Je suis l'IA de Florian")


def test_numbers_come_from_a_cited_sheet():
    other = knowledge.Source("suisse", "Switzerland", "Available within 4 months.")
    model = Scripted(reply("Je cours depuis 4 ans."))
    assert answer("Depuis quand ?", "fr", lambda q: [SOURCE, other], model, [])[0]["text"] == UNSUPPORTED["fr"][0]


def test_what_is_left_of_a_repeated_story_is_not_shown_alone():
    story = "J'ai monté cette course de zéro avec mes amis. On a tout construit nous-mêmes en trois semaines."
    history = [{"role": "assistant", "content": [{"text": story}]}]
    assert said_by(Scripted(reply(f"Voici un exemple. {story}")), history=history)[0] == REPEATED["fr"][0]


def test_checks_know_numbers_in_words():
    facts = known(["Rebuilt in three weeks, over 1,000 people, see palvadeau.ch."])
    kept = "En 3 semaines, pour 1 000 personnes, voir palvadeau.ch."
    assert supported(f"{kept} En 4 jours. Voir palvadeau.com.", facts) == kept
    assert fresh("- Un, deux\n- Trois", []) == "- Un, deux\n- Trois"


def test_sampling_parameters_are_for_nova_only():
    nova, claude = (request(m, "Overbound ?", "fr", [SOURCE], [], "") for m in ("eu.amazon.nova-lite-v1:0", "claude"))
    assert nova["inferenceConfig"]["temperature"] == 0
    assert "temperature" not in claude["inferenceConfig"] and "additionalModelRequestFields" not in claude


def test_an_approved_answer_already_given_is_not_shown_to_the_model_again():
    entry, _ = find("C'est quoi, Overbound ?")
    history = [{"role": "assistant", "content": [{"text": entry["fr_answer"]}]}]
    sent = [request("m", "?", "fr", [SOURCE], h, "")["messages"][-1]["content"][0]["text"] for h in ([], history)]
    own_words = [text.split("Conversation so far")[0] for text in sent]
    assert [entry["fr_answer"] in text for text in own_words] == [True, False]


def send(client, key, text):
    response = client.post(f"/conversations/{key}/messages", json={"text": text})
    return [json.loads(line) for line in response.text.splitlines()]


def test_conversation_flow(client):
    """A ready-made question gets its approved answer, without the model. Asked again, it is the same."""
    key = client.post("/conversations", json={"lang": "fr"}).json()["id"]
    question = "Quelles certifications as-tu ?"
    events = send(client, key, question)
    assert [e["type"] for e in events] == ["answer", "sources", "show_evidence", "suggestions"]
    assert events[0]["text"] == find(question)[0]["fr_answer"] and main.usage["count"] == 0
    assert question not in events[3]["items"]
    body = client.get(f"/sources/{events[2]['sourceId']}").json()
    assert body["title"] and body["body"]
    assert send(client, key, question)[0]["text"] == events[0]["text"] and main.usage["count"] == 0
    assert client.delete(f"/conversations/{key}").status_code == 204
    assert client.post(f"/conversations/{key}/messages", json={"text": "a"}).status_code == 404


def test_titles_follow_the_language_of_the_question(client):
    key = client.post("/conversations", json={"lang": "fr"}).json()["id"]
    titles = [send(client, key, q)[1]["items"][0]["title"] for q in ("Comment te contacter ?", "Are you a bot?")]
    assert titles == ["Contact et CV", "About this AI"]


def test_next_questions_can_change_language(client):
    key = client.post("/conversations", json={"lang": "fr"}).json()["id"]
    items = send(client, key, "C'est quoi, Overbound ?")[-1]["items"]
    english = client.get("/suggestions", params={"lang": "en", "conversation": key}).json()
    assert english == [find(item)[0]["en"] for item in items]
    assert client.get("/suggestions", params={"lang": "en", "conversation": "gone"}).json() == suggest("en")


def test_suggestions_never_repeat_and_cover_everything():
    """Clicking only: every question is offered until it is answered, up to the last one."""
    said, topic = [], None
    for left in range(len(unsaid([])), 0, -1):
        offered = suggest("fr", said, topic)
        assert len(set(offered)) == min(COUNT, left)
        entry = find(offered[0])[0]
        assert entry["fr_answer"] not in said
        said.append(entry["fr_answer"])
        topic = entry["topic"]
    assert len(said) > main.MAX_MESSAGES
    assert suggest("en", said) == []


def test_an_interested_visitor_is_shown_the_way_to_contact_him():
    answers = [entry["fr_answer"] for entry in unsaid([])[:3]]
    assert "Comment te contacter ?" not in suggest("fr", answers[:2])
    assert suggest("fr", answers)[-1] == "Comment te contacter ?"


def test_another_wording_counts_as_the_question():
    assert find("vous êtes une IA")[0] is find("Tu es vraiment Florian ?")[0]
    assert find("Et tes faiblesses ?") == find("Tes faiblesses ?") is not None


def test_a_recruiter_who_introduces_a_position_gets_the_approved_welcome():
    welcome = find("Je recrute un développeur")[0]
    for text, lang in (("Bonjour, je suis Julie, je recrute un développeur pour une banque à Genève.", "fr"),
                       ("Je suis CTO d'une startup à Lausanne, on cherche un full-stack.", "fr"),
                       ("Hi, I'm Mark, I hire Java developers for an insurance company.", "en"),
                       ("We’re looking for a senior engineer", "en")):
        assert find(text, "fr") == (welcome, lang)
    for text in ("Je cherche ton CV", "Je recrute un développeur Java, tu es opérationnel ?", "On cherche encore"):
        assert find(text) is None


def test_any_question_about_pay_gets_the_approved_answer():
    pay = find("Quelles sont tes prétentions salariales ?")[0]
    assert find("Ton salaire idéal, ce serait combien ?") == find("Niveau rémunération, tu vises quoi ?") == (pay, "fr")
    assert find("Any salary range in mind?") == (pay, "en")
    assert find("Combien de salariés chez Overbound ?") is None


def test_tell_me_more_goes_on_with_the_same_subject(client):
    key = client.post("/conversations", json={"lang": "fr"}).json()["id"]
    on_topic = [q["fr_answer"] for q in unsaid([], "overbound")]
    texts = ["C'est quoi, Overbound ?"] + ["Tu peux développer ?", "Et après ?"] * 2
    assert [send(client, key, text)[0]["text"] for text in texts] == on_topic[:len(texts)]
    assert send(client, client.post("/conversations", json={}).json()["id"], "Continue")[0]["text"] not in on_topic


def test_a_nod_goes_on_with_the_subject_in_the_language_of_the_page(client):
    key = client.post("/conversations", json={"lang": "en"}).json()["id"]
    texts = [send(client, key, text)[0]["text"] for text in ("Ok", "React or Vue?", "Ok")]
    first, second, *_ = unsaid([], "competences")
    assert texts == [find("Okay", "en")[0]["en_answer"], second["en_answer"], first["en_answer"]]


def test_a_copy_of_an_approved_answer_is_given_word_for_word():
    exact, other = (find(q)[0]["fr_answer"] for q in ("C'est quoi, Overbound ?", "Pourquoi la Suisse ?"))
    assert said_by(Scripted(reply(exact.replace("chronométré", "chronomaitré"))))[0] == exact
    assert said_by(Scripted(reply(f"{exact}\n\n{other}")))[0] == exact


def test_approved_answers_follow_the_rules(client):
    facts = known([knowledge.read(path)["body"] for path in knowledge.KNOWLEDGE_DIR.glob("*.md")])
    seen = set()
    for entry in ready():
        assert "topic" not in entry or (knowledge.KNOWLEDGE_DIR / f"{entry['topic']}.md").exists()
        for lang, other in (("fr", "en"), ("en", "fr")):
            text = entry[f"{lang}_answer"]
            assert question_language(text, other) == lang
            assert supported(text, facts) == text, "a number or a link is in no sheet"
            assert fresh(text, [e[f"{lang}_answer"] for e in ready() if e is not entry]) == text, "said elsewhere"
            for wording in wordings(entry, lang):
                assert find(wording, lang) == (entry, lang), "two entries share this question"
                seen.add(wording)
    assert len(seen) > 100
    assert client.get("/suggestions?lang=en").json() == suggest("en")


def test_limits(client, monkeypatch):
    key = client.post("/conversations", json={}).json()["id"]
    assert client.post(f"/conversations/{key}/messages", json={"text": "x" * 501}).status_code == 422
    for _ in range(main.MAX_MESSAGES):
        last = send(client, key, "overbound")
    assert last[-1] == {"type": "suggestions", "items": []}
    refused = client.post(f"/conversations/{key}/messages", json={"text": "overbound"})
    assert (refused.status_code, refused.json()["detail"]) == (429, "session_limit")

    monkeypatch.setattr(main, "DAILY_CAP", main.usage["count"])
    key = client.post("/conversations", json={}).json()["id"]
    refused = client.post(f"/conversations/{key}/messages", json={"text": "overbound"})
    assert (refused.status_code, refused.json()["detail"]) == (429, "daily_limit")
    assert send(client, key, "Parle-moi de toi")[0]["text"] == ready()[0]["fr_answer"]


def test_a_reply_in_the_wrong_language_is_written_again():
    model = Scripted(reply("I built this race with my friends and it was hard."), reply("J'ai monté cette course avec mes amis."))
    assert said_by(model)[0] == "J'ai monté cette course avec mes amis." and model.calls == 2


def test_what_the_model_adds_to_an_approved_answer_stays():
    exact = find("Quelles certifications as-tu ?")[0]["fr_answer"]
    text = f"{exact} En revanche, je n'ai jamais fait tourner seul des clusters de production, et je le dis avant de commencer."
    assert "jamais fait tourner seul" in said_by(Scripted(reply(text)))[0]


def test_a_reply_about_him_is_written_again_in_the_first_person():
    model = Scripted(reply("Non, il a travaillé pour eux par Neurones IT."), reply("Non, j'ai travaillé pour eux par Neurones IT."))
    assert said_by(model, "A-t-il travaillé pour Kering ?")[0].startswith("Non, j'ai") and model.calls == 2


def test_a_reply_without_any_pronoun_is_not_taken_for_the_third_person():
    model = Scripted(reply("From September, and the exact day is open."))
    assert said_by(model, "When can he start?")[0].startswith("From September") and model.calls == 1


def test_a_figure_asked_again_is_said_again():
    said_before = [{"role": "assistant", "content": [{"text": "Ce jour-là, on était plus de 320 sur la ligne de départ."}]}]
    text = "On était plus de 320 sur la ligne de départ."
    assert said_by(Scripted(reply(text)), history=said_before)[0] == text


def test_the_limits_are_sent_only_when_the_question_is_close_to_them():
    others = [knowledge.Source("a", "A", "a"), knowledge.Source("b", "B", "b")]
    limits, sent = knowledge.Source("adequation", "Limits", "l"), []

    class Spy(Scripted):
        def answer(self, question, lang, sources, history, note):
            sent.append([s.id for s in sources])
            return super().answer()

    for found in ([limits, *others], [*others, limits]):
        answer("Une question ?", "fr", lambda q: found, Spy(reply("Bonjour.", "chat", [])), [])
    assert sent == [["adequation", "a", "b"], ["a", "b"]]
