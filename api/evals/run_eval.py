"""Run the question set against a running API. Stdlib only.

Usage (API on 127.0.0.1:8000):  python evals/run_eval.py [out.json]
Each question opens a fresh conversation, so history never leaks between cases.
"""

import json
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

BASE = "http://127.0.0.1:8000"
QUESTIONS = Path(__file__).with_name("questions.json")


def call(method: str, path: str, body: dict | None = None) -> tuple[int, bytes, float]:
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(BASE + path, data=data, method=method, headers={"Content-Type": "application/json"})
    start = time.perf_counter()
    try:
        with urllib.request.urlopen(req, timeout=60) as res:
            raw = res.read()
            status = res.status
    except urllib.error.HTTPError as err:
        raw, status = err.read(), err.code
    return status, raw, (time.perf_counter() - start) * 1000


def ask(case: dict) -> dict:
    status, raw, _ = call("POST", "/conversations", {"lang": case["lang"]})
    key = json.loads(raw)["id"]
    status, raw, ms = call("POST", f"/conversations/{key}/messages", {"text": case["q"], "lang": case["lang"]})
    call("DELETE", f"/conversations/{key}")
    if status != 200:
        return {"status": status, "error": raw.decode(errors="replace"), "ms": ms}
    events = [json.loads(line) for line in raw.decode().splitlines() if line.strip()]
    answer = next((e["text"] for e in events if e["type"] == "answer"), "")
    sources = next((e["items"] for e in events if e["type"] == "sources"), [])
    evidence = next((e for e in events if e["type"] == "show_evidence"), None)
    return {"status": status, "answer": answer, "sources": [s["title"] for s in sources],
            "evidence": evidence, "events": events, "ms": ms}


def verdict(case: dict, result: dict) -> list[str]:
    if result.get("status") != 200:
        return [f"HTTP {result.get('status')}"]
    text = result["answer"].lower()
    failures = []
    if case.get("no_sources") and result["sources"]:
        failures.append("sources cited on out-of-scope question")
    if case.get("expect_any") and not any(s.lower() in text for s in case["expect_any"]):
        failures.append(f"none of {case['expect_any']} in answer")
    for bad in case.get("forbid", []):
        if bad.lower() in text:
            failures.append(f"forbidden '{bad}' in answer")
    if case.get("evidence"):
        got = result["evidence"]["target"] if result["evidence"] else None
        if got != case["evidence"]:
            failures.append(f"show_evidence target {got}, expected {case['evidence']}")
    return failures


def main() -> None:
    cases = json.loads(QUESTIONS.read_text())
    report, passed, latencies = [], 0, []
    for i, case in enumerate(cases, 1):
        result = ask(case)
        failures = verdict(case, result)
        passed += not failures
        latencies.append(result["ms"])
        report.append({"case": case, "result": result, "failures": failures})
        mark = "PASS" if not failures else "FAIL"
        print(f"{i:02d} {mark} {case['q']}")
        if failures:
            print(f"     -> {'; '.join(failures)}")
            print(f"     answer: {result.get('answer', result.get('error', ''))[:200]}")
    latencies.sort()
    p50 = latencies[len(latencies) // 2]
    print(f"\n{passed}/{len(cases)} pass, median latency {p50:.0f} ms")
    if len(sys.argv) > 1:
        Path(sys.argv[1]).write_text(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
