"""Scoring rules of the AtlasAssist benchmark."""

from pathlib import Path

import pytest

from evaluation.atlasassist_benchmark import REFUSAL, evidence_ranks, load_benchmark, score, summarize


def _generation(answer: str, cited: list[int], context: bool = True) -> dict:
    return {
        "answer": answer,
        "context_available": context,
        "sources": [{"citation_id": 1, "chunk_id": 10}, {"citation_id": 2, "chunk_id": 20}],
        "citation_validation": {"cited_ids": cited, "invalid_citations": []},
    }


RESULTS = [
    {"chunk_id": 10, "chunk_text": "unrelated", "distance": 0.2},
    {"chunk_id": 20, "chunk_text": "To  reset it,\nuse Recovery mode.", "distance": 0.3},
]
RECORD = {
    "type": "simple",
    "language": "en",
    "question": "How do I reset it?",
    "evidence": [{"anchor": "reset it, use recovery mode"}, {"anchor": "absent"}],
}


def test_frozen_benchmark_loads_and_rejects_changes(tmp_path: Path) -> None:
    assert len(load_benchmark()) == 28
    changed = tmp_path / "changed.jsonl"
    changed.write_text("{}", encoding="utf-8")
    with pytest.raises(ValueError, match="differs"):
        load_benchmark(changed)


def test_score_uses_evidence_rank_and_cited_chunk() -> None:
    assert evidence_ranks(["reset it, use recovery mode"], [r["chunk_text"] for r in RESULTS]) == [2]

    good = score(RECORD, RESULTS, _generation("Use the recovery mode of the system [2]", [2]))
    assert (good["hit"], good["reciprocal_rank"], good["recall"]) == (True, 0.5, 0.5)
    assert (good["cites"], good["cites_evidence"], good["language_ok"], good["refused"]) == (True, True, True, False)

    # The backend found the passage with another query, so RESULTS alone cannot identify it.
    cited = _generation("Use the recovery mode of the system [2]", [2])
    assert score(RECORD, RESULTS[:1], cited)["cites_evidence"] is False
    found_elsewhere = score(RECORD, RESULTS[:1], cited, evidence_results=RESULTS)
    assert (found_elsewhere["cites_evidence"], found_elsewhere["hit"]) == (True, False)

    wrong = score(RECORD, RESULTS, _generation("Utilisez le mode de secours [1]", [1]))
    assert (wrong["cites"], wrong["cites_evidence"], wrong["language_ok"]) == (True, False, False)


@pytest.mark.parametrize(
    ("answer", "refused"),
    [
        ("Je n'ai pas assez d'informations dans les documents.", True),
        ("Le prix ne figure pas dans les informations fournies.", True),
        ("لا أملك معلومات كافية في الوثائق", True),
        ("Il ne faut pas utiliser le SMS [1]", False),
        ("Do not share your password [1]", False),
    ],
)
def test_refusal_detection(answer: str, refused: bool) -> None:
    assert bool(REFUSAL.search(answer)) is refused


def test_summary_separates_unanswerable_questions() -> None:
    answered = {**RECORD, **score(RECORD, RESULTS, _generation("Use the mode [2]", [2])), "answer_seconds": 1.0}
    none = {**RECORD, "type": "none", "evidence": []}
    refused = {**none, **score(none, RESULTS, _generation("", [], context=False)), "answer_seconds": 3.0}

    summary = summarize([answered, refused])

    assert summary["overall"]["hit@5"] == 1.0
    assert (summary["overall"]["wrongly_refused"], summary["overall"]["correctly_refused"]) == (0.0, 1.0)
    assert summary["latency_seconds"] == {"median": 2.0, "max": 3.0}
