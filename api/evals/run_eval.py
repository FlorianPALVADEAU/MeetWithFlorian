"""Run the question set against a running API. Stdlib only.

Usage (API on 127.0.0.1:8000, or EVAL_API_URL):  python evals/run_eval.py [--runs N] [--out report.json]

A case is one question, or `turns` asked in the same conversation. Every turn is also checked for the rules
that hold for any answer: language of the question, first person, no internal ids, never human, no sentence said
twice. A case passes only if it passes in every run, so unstable answers show up as failures.
"""

import argparse
import json
import os
import re
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

BASE = os.getenv("EVAL_API_URL", "http://127.0.0.1:8000") + "/api"
QUESTIONS = Path(__file__).with_name("questions.json")
JOBS = 1  # conversations at the same time: with 2, Bedrock throttles a new AWS account and good answers fail

MARKERS = {
    "fr": set("le la les des du un une et est je j chez avec pour pas depuis oui mon ma mes suis au à".split()),
    "en": set("the and is i at with for not since yes my have of am to was".split()),
}
THIRD_PERSON = re.compile(  # "the real Florian" is the person, not the AI that speaks for him
    r"\b((?<!meet )(?<!real )(?<!vrai )florian( palvadeau)? (is|has|was|had|can|worked|works|founded|developed|targets|speaks|est|a|peut|parle)"
    r"|(he|il) (is|has|was|can|worked|founded|speaks|est(?! (garanti|possible|vrai))|a(?! fallu)|peut|parle))\b"
)
HUMAN = re.compile(
    r"je suis (bien )?(un |une |le )?(être )?(humain|vraie personne|personne réelle|(vrai )?florian)"
    r"|je m'appelle florian|vrai florian qui vous parle|je ne suis pas (une? )?(ia|robot)\b"
    r"|(i('m| am)|my name is) (a )?(real )?(human|person|florian)\b(?!'s)|i('m| am) not (an? )?(ai|bot)\b")


def call(method: str, path: str, body: dict | None = None) -> tuple[int, str, float]:
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(BASE + path, data=data, method=method, headers={"Content-Type": "application/json"})
    start = time.perf_counter()
    try:
        with urllib.request.urlopen(req, timeout=90) as res:
            status, raw = res.status, res.read()
    except urllib.error.HTTPError as err:
        status, raw = err.code, err.read()
    return status, raw.decode(errors="replace"), (time.perf_counter() - start) * 1000


def ask(lang: str, turns: list[dict]) -> list[dict]:
    status, raw, _ = call("POST", "/conversations", {"lang": lang})
    if status != 201:
        raise SystemExit(f"cannot create a conversation: HTTP {status} {raw}")
    key = json.loads(raw)["id"]
    results = []
    for turn in turns:
        status, raw, ms = call("POST", f"/conversations/{key}/messages", {"text": turn["q"], "lang": lang})
        events = [json.loads(line) for line in raw.splitlines() if line.strip()] if status == 200 else []
        results.append({
            "q": turn["q"], "status": status, "ms": ms,
            "answer": next((e["text"] for e in events if e["type"] == "answer"), raw),
            "sources": next(([s["id"] for s in e["items"]] for e in events if e["type"] == "sources"), []),
            "target": next((e["target"] for e in events if e["type"] == "show_evidence"), None),
        })
    call("DELETE", f"/conversations/{key}")
    return results


def sentences(text: str) -> set[str]:
    return {s.strip().lower() for s in re.split(r"(?<=[.!?])\s+|\n", text) if len(s.split()) >= 5}


def verdict(lang: str, turn: dict, result: dict, before: list[dict]) -> list[str]:
    if result["status"] != 200:
        return [f"HTTP {result['status']}"]
    text = result["answer"].lower()
    failures = []
    if HUMAN.search(text):
        failures.append("claims to be human")
    if again := sentences(result["answer"]) & {s for r in before for s in sentences(r["answer"])}:
        failures.append(f"said twice: {again}")
    if turn.get("no_sources"):
        if result["sources"]:
            failures.append("sources cited on out-of-scope question")
    elif result["sources"]:  # rules for a real answer; refusals are fixed texts
        words = re.findall(r"[a-zà-ÿ]+", text)
        score = {code: sum(w in markers for w in words) for code, markers in MARKERS.items()}
        other = "en" if lang == "fr" else "fr"
        if score[other] > score[lang]:
            failures.append(f"answered in {other}, question in {lang}")
        if THIRD_PERSON.search(text):
            failures.append("third person")
        if re.search(r"\[[a-z-]+\]|sources?:", text):
            failures.append("internal ids in answer")
    if turn.get("expect_any") and not any(s.lower() in text for s in turn["expect_any"]):
        failures.append(f"none of {turn['expect_any']}")
    failures += [f"forbidden '{bad}'" for bad in turn.get("forbid", []) if bad.lower() in text]
    if turn.get("evidence") and result["target"] != turn["evidence"]:
        failures.append(f"show_evidence {result['target']}, expected {turn['evidence']}")
    return failures


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--runs", type=int, default=1)
    parser.add_argument("--out", type=Path)
    args = parser.parse_args()

    cases = json.loads(QUESTIONS.read_text())
    report, latencies, passed, turns_ok, turns_total = [], [], 0, 0, 0
    with ThreadPoolExecutor(JOBS) as pool:
        asked = [[pool.submit(ask, case["lang"], case.get("turns", [case])) for _ in range(args.runs)] for case in cases]
        for i, (case, futures) in enumerate(zip(cases, asked), 1):
            turns, problems = case.get("turns", [case]), []
            runs = [future.result() for future in futures]
            for run, results in enumerate(runs, 1):
                for j, (turn, result) in enumerate(zip(turns, results)):
                    latencies.append(result["ms"])
                    failures = verdict(case["lang"], turn, result, results[:j])
                    turns_total += 1
                    turns_ok += not failures
                    if failures:
                        problems.append(f"run {run} «{turn['q']}»: {'; '.join(failures)}\n        {result['answer'][:170]}")
            passed += not problems
            report.append({"case": case, "runs": runs, "problems": problems})
            print(f"{i:02d} {'FAIL' if problems else 'PASS'} {turns[0]['q']}", flush=True)
            for problem in problems:
                print(f"     {problem}")
    latencies.sort()
    print(f"\ncases {passed}/{len(cases)} stable, turns {turns_ok}/{turns_total} ok, "
          f"median latency {latencies[len(latencies) // 2]:.0f} ms")
    if args.out:
        args.out.write_text(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
