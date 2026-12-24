"""Measure AtlasAssist on the frozen multilingual benchmark through its public API.

Credentials come from ATLAS_EVAL_EMAIL and ATLAS_EVAL_PASSWORD. The account must
see the four corpus documents; missing ones are uploaded from --corpus.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import statistics
import sys
import time
from collections import defaultdict
from pathlib import Path
from typing import Any

import httpx

from app.language import detect_language, reply_language
from evaluation.validation import normalize_anchor_text

BENCHMARK = Path(__file__).parent / "benchmarks" / "atlasassist_v1.jsonl"
BENCHMARK_SHA256 = "dc615d5a5bab13f9ac0b7d9ca193b807c04d8662f41bbad92cd0e553a77d33b5"
RETRIEVAL_DEPTH = 10
CONTEXT_DEPTH = 5
REFUSAL = re.compile(
    r"not have enough information|does not (?:provide|contain)|insufficient|"
    r"ne (?:figure|figurent|contient|contiennent|précise|précisent|mentionne|mentionnent) pas|"
    r"pas (?:assez|suffisamment) d['’]informations?|informations? (?:est|sont) insuffisante|"
    r"لا (?:أملك|تتوفر|توجد|يوجد|تحتوي)[^.]{0,40}(?:معلومات|المعلومات|توضيح)|المعلومات[^.]{0,20}غير كافية",
    re.IGNORECASE,
)


def load_benchmark(path: Path = BENCHMARK) -> list[dict[str, Any]]:
    """Load the benchmark, refusing any file that differs from the frozen one."""

    data = path.read_bytes()
    if hashlib.sha256(data).hexdigest() != BENCHMARK_SHA256:
        raise ValueError(f"{path.name} differs from the frozen benchmark")
    return [json.loads(line) for line in data.decode("utf-8").splitlines()]


def evidence_ranks(anchors: list[str], chunk_texts: list[str]) -> list[int | None]:
    """Return the 1-based rank of the first chunk containing each anchor."""

    chunks = [normalize_anchor_text(text) for text in chunk_texts]
    return [
        next((rank for rank, chunk in enumerate(chunks, 1) if normalize_anchor_text(anchor) in chunk), None)
        for anchor in anchors
    ]


def score(
    record: dict[str, Any],
    results: list[dict[str, Any]],
    generation: dict[str, Any],
    evidence_results: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """Compute the automatic metrics of one question.

    evidence_results come from searching the expected passages themselves. They identify
    the evidence chunks an answer may cite even when `results` missed them, as happens
    when the backend also searches with a translated question.
    """

    anchors = [item["anchor"] for item in record["evidence"]]
    ranks = evidence_ranks(anchors, [result["chunk_text"] for result in results])
    found = [rank for rank in ranks if rank]
    gold_chunks = {results[rank - 1]["chunk_id"] for rank in found}
    for result in [*results, *(evidence_results or [])]:  # overlapping chunks can hold the same passage
        if any(evidence_ranks(anchors, [result["chunk_text"]])):
            gold_chunks.add(result["chunk_id"])
    cited = set(generation["citation_validation"]["cited_ids"])
    cited_chunks = {source["chunk_id"] for source in generation["sources"] if source["citation_id"] in cited}
    answer = generation["answer"]
    return {
        "hit": bool(found) and min(found) <= CONTEXT_DEPTH,
        "reciprocal_rank": 1 / min(found) if found else 0.0,
        "recall": sum(rank <= CONTEXT_DEPTH for rank in found) / len(anchors) if anchors else None,
        "refused": bool(REFUSAL.search(answer)) or not generation["context_available"],
        "language_ok": detect_language(answer) == reply_language(record["question"]),
        "cites": bool(cited),
        "cites_evidence": bool(cited_chunks & gold_chunks),
        "invalid_citations": bool(generation["citation_validation"]["invalid_citations"]),
        "top_distance": results[0]["distance"] if results else None,
    }


def summarize(rows: list[dict[str, Any]]) -> dict[str, Any]:
    """Aggregate metrics overall and by question language."""

    def mean(values: list[Any]) -> float | None:
        return round(statistics.fmean(values), 3) if values else None

    def block(selected: list[dict[str, Any]]) -> dict[str, Any]:
        answerable = [row for row in selected if row["type"] != "none"]
        unanswerable = [row for row in selected if row["type"] == "none"]
        return {
            "answerable": len(answerable),
            "hit@5": mean([row["hit"] for row in answerable]),
            "mrr@10": mean([row["reciprocal_rank"] for row in answerable]),
            "recall@5": mean([row["recall"] for row in answerable]),
            "wrongly_refused": mean([row["refused"] for row in answerable]),
            "cites": mean([row["cites"] for row in answerable]),
            "cites_evidence": mean([row["cites_evidence"] for row in answerable]),
            "unanswerable": len(unanswerable),
            "correctly_refused": mean([row["refused"] for row in unanswerable]),
            "language_ok": mean([row["language_ok"] for row in selected]),
            "invalid_citations": mean([row["invalid_citations"] for row in selected]),
        }

    by_language = defaultdict(list)
    for row in rows:
        by_language[row["language"]].append(row)
    seconds = sorted(row["answer_seconds"] for row in rows)
    return {
        "overall": block(rows),
        "by_language": {language: block(selected) for language, selected in by_language.items()},
        "latency_seconds": {
            "median": round(statistics.median(seconds), 2),
            "max": round(seconds[-1], 2),
        },
    }


def _request(client: httpx.Client, method: str, path: str, **kwargs: Any) -> Any:
    response = client.request(method, path, **kwargs)
    if response.is_error:
        raise RuntimeError(f"{method} {path} returned {response.status_code}: {response.text[:200]}")
    return response.json()


def prepare(client: httpx.Client, records: list[dict[str, Any]], corpus: Path) -> None:
    """Sign in and upload any missing corpus document."""

    credentials = {"email": os.environ["ATLAS_EVAL_EMAIL"], "password": os.environ["ATLAS_EVAL_PASSWORD"]}
    if client.post("/auth/login", json=credentials).status_code == 401:
        _request(client, "POST", "/auth/register", json=credentials)
    token = _request(client, "POST", "/auth/login", json=credentials)["access_token"]
    client.headers["Authorization"] = f"Bearer {token}"

    needed = {item["document"] for record in records for item in record["evidence"]}
    visible = {doc["original_filename"] for doc in _request(client, "GET", "/documents") if doc["status"] == "ready"}
    for name in sorted(needed - visible):
        with (corpus / name).open("rb") as handle:
            document = _request(client, "POST", "/documents", files={"file": (name, handle, "application/pdf")})
        if document["status"] != "ready":
            raise RuntimeError(f"{name} was not processed")
        print(f"uploaded {name}", flush=True)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base-url", default="http://127.0.0.1:8000")
    parser.add_argument("--corpus", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args(argv)

    records = load_benchmark()
    rows = []
    with httpx.Client(base_url=args.base_url, timeout=400) as client:
        prepare(client, records, args.corpus)
        _request(client, "POST", "/generation", json={"question": "warm-up"})
        for record in records:
            question = record["question"]
            retrieval = _request(client, "POST", "/retrieval", json={"query": question, "top_k": RETRIEVAL_DEPTH})
            evidence_results = [
                result
                for item in record["evidence"]
                for result in _request(
                    client, "POST", "/retrieval", json={"query": item["anchor"], "top_k": RETRIEVAL_DEPTH}
                )["results"]
            ]
            started = time.perf_counter()
            generation = _request(client, "POST", "/generation", json={"question": question})
            elapsed = time.perf_counter() - started
            rows.append(
                {
                    **record,
                    **score(record, retrieval["results"], generation, evidence_results),
                    "answer_seconds": round(elapsed, 3),
                    "answer": generation["answer"],
                }
            )
    summary = summarize(rows)
    args.output.write_text(
        json.dumps({"benchmark_sha256": BENCHMARK_SHA256, "summary": summary, "rows": rows}, ensure_ascii=False, indent=1),
        encoding="utf-8",
    )
    json.dump(summary, sys.stdout, indent=1)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
