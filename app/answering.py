"""Grounded answer orchestration for M9 generation."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from sqlalchemy.orm import Session

from app.citations import validate_citations
from app.config import get_settings
from app.context import ContextSource, assemble_context, format_sources
from app.generation import OllamaGenerationError, generate_answer
from app.language import detect_language, reply_language
from app.prompting import (
    DARIJA_TRANSLATION_PROMPT,
    INSUFFICIENT_INFORMATION,
    build_localized_user_prompt,
    build_user_prompt,
    resolve_prompt_definition,
)
from app.retrieval import RetrievalResult, retrieve_chunks

INSUFFICIENT_INFORMATION_MESSAGE = INSUFFICIENT_INFORMATION["en"]


@dataclass(frozen=True)
class GroundedAnswer:
    """A grounded answer and the supporting retrieved source metadata."""

    answer: str
    context_available: bool
    sources: list[ContextSource]
    citation_validation: dict[str, Any]


def _retrieve_with_translation(
    session: Session, current_user: Any, question: str, top_k: int | None
) -> list[RetrievalResult]:
    """Search with a Darija question and its French translation, keeping the closest chunks.

    The embedding model handles Darija poorly. The translation can be wrong, so it only
    widens the search and the answer is still generated from the original question.
    """

    results = retrieve_chunks(session, current_user, question, top_k=top_k).results
    translation = generate_answer(DARIJA_TRANSLATION_PROMPT, question).strip()[:500]
    if not translation:
        return results
    closest: dict[int, RetrievalResult] = {}
    for result in [*results, *retrieve_chunks(session, current_user, translation, top_k=top_k).results]:
        known = closest.get(result.chunk_id)
        if known is None or result.distance < known.distance:
            closest[result.chunk_id] = result
    limit = top_k if top_k is not None else get_settings().retrieval_default_top_k
    return sorted(closest.values(), key=lambda result: (result.distance, result.chunk_id))[:limit]


def answer_question(
    session: Session,
    current_user: Any,
    question: str,
    *,
    top_k: int | None = None,
) -> GroundedAnswer:
    """Render a grounded answer using the authenticated user's retrieved chunks."""

    normalized_question = (question or "").strip()
    if not normalized_question:
        raise ValueError("question must not be blank")

    settings = get_settings()
    prompt = resolve_prompt_definition(settings.generation_prompt_id)
    if prompt.localized and detect_language(normalized_question) == "darija":
        results = _retrieve_with_translation(session, current_user, normalized_question, top_k)
    else:
        results = retrieve_chunks(session, current_user, normalized_question, top_k=top_k).results
    language = reply_language(normalized_question) if prompt.localized else "en"
    max_distance = settings.retrieval_max_distance
    if not results or (
        max_distance is not None and min(result.distance for result in results) > max_distance
    ):
        return GroundedAnswer(
            answer=INSUFFICIENT_INFORMATION[language],
            context_available=False,
            sources=[],
            citation_validation={
                "cited_ids": [],
                "valid": True,
                "invalid_citations": [],
            },
        )

    context = assemble_context(results)
    if prompt.localized:
        user_prompt = build_localized_user_prompt(
            normalized_question, format_sources(context.sources), language
        )
    else:
        user_prompt = build_user_prompt(normalized_question, context.context_text)
    generated_answer = generate_answer(prompt.system_prompt, user_prompt)
    citation_validation = validate_citations(generated_answer, context.citation_map)

    return GroundedAnswer(
        answer=generated_answer,
        context_available=True,
        sources=context.sources,
        citation_validation=citation_validation,
    )


__all__ = ["GroundedAnswer", "INSUFFICIENT_INFORMATION_MESSAGE", "answer_question"]
