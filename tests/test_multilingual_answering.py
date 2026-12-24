"""Language detection, localized prompting, the relevance limit, and generation options."""

import json

import pytest
from pydantic import ValidationError

from app import answering, generation
from app.config import Settings, get_settings
from app.language import detect_language, reply_language
from app.prompting import ATLASASSIST_PROMPT, ATLASASSIST_PROMPT_ID, INSUFFICIENT_INFORMATION
from app.retrieval import RetrievalResult


# None of these sentences comes from the benchmark used to measure the system.
@pytest.mark.parametrize(
    ("text", "language", "reply"),
    [
        ("Mon écran reste noir au démarrage", "fr", "fr"),
        ("The printer is not responding, what should I do?", "en", "en"),
        ("الطابعة لا تعمل منذ الصباح", "ar", "ar"),
        ("lpc dyali tqil bezzaf, chno ndir ?", "darija", "fr"),
        ("wach kayn chi moshkil f serveur ?", "darija", "fr"),
        ("كيفاش نصلح الواي فاي ديالي؟", "darija", "ar"),
        ("Le protocole IPv4 et le format mp3 sont supportés", "fr", "fr"),
        ("VPN", "fr", "fr"),
        ("", "fr", "fr"),
    ],
)
def test_language_detection(text: str, language: str, reply: str) -> None:
    assert detect_language(text) == language
    assert reply_language(text) == reply


@pytest.fixture
def ask(monkeypatch: pytest.MonkeyPatch):
    prompts: list[tuple[str, str]] = []

    def run(question: str, distance: float = 0.1, max_distance: float | None = 0.6):
        result = RetrievalResult(
            document_id=1,
            chunk_id=2,
            chunk_order=0,
            chunk_text="Hold Shift while booting.",
            distance=distance,
            document_name="guide.pdf",
            page_start=12,
            page_end=12,
        )
        monkeypatch.setattr(get_settings(), "generation_prompt_id", ATLASASSIST_PROMPT_ID)
        monkeypatch.setattr(get_settings(), "retrieval_max_distance", max_distance)
        monkeypatch.setattr(
            answering, "retrieve_chunks", lambda *args, **kwargs: type("Response", (), {"results": [result]})()
        )
        monkeypatch.setattr(
            answering, "generate_answer", lambda system, user: prompts.append((system, user)) or "Answer [1]"
        )
        return answering.answer_question(None, None, question), prompts

    return run


@pytest.mark.parametrize(
    ("question", "name", "code"),
    [
        ("Comment démarrer en mode secours ?", "French", "fr"),
        ("How do I boot in recovery mode?", "English", "en"),
        ("كيف أشغل وضع الاسترداد؟", "Arabic", "ar"),
    ],
)
def test_prompt_requests_question_language(ask, question: str, name: str, code: str) -> None:
    answer, [(system, user)] = ask(question)

    assert answer.answer == "Answer [1]"
    assert system == ATLASASSIST_PROMPT
    assert "[1] (guide.pdf, page 12)\nHold Shift while booting." in user
    assert f"Answer in {name}" in user
    assert INSUFFICIENT_INFORMATION[code] in user
    assert "Chunk ID" not in user


def test_distant_context_is_refused_without_generation(ask) -> None:
    answer, prompts = ask("Comment demander un congé ?", distance=0.61)

    assert answer.answer == INSUFFICIENT_INFORMATION["fr"]
    assert (answer.context_available, answer.sources, prompts) == (False, [], [])


@pytest.mark.parametrize(("distance", "limit"), [(0.6, 0.6), (1.9, None)])
def test_context_within_limit_or_without_limit_is_answered(ask, distance: float, limit: float | None) -> None:
    answer, prompts = ask("Comment faire ?", distance=distance, max_distance=limit)

    assert answer.context_available and len(prompts) == 1


def test_generation_sends_bounded_options(monkeypatch: pytest.MonkeyPatch) -> None:
    sent: dict = {}

    class FakeResponse:
        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def read(self) -> bytes:
            return b'{"message": {"content": "ok"}}'

    def fake_urlopen(request, timeout):
        sent.update(json.loads(request.data))
        return FakeResponse()

    monkeypatch.setattr(generation, "urlopen", fake_urlopen)
    generation.generate_answer("system", "user")

    settings = get_settings()
    assert sent["options"] == {
        "temperature": settings.generation_temperature,
        "num_predict": settings.generation_max_tokens,
    }


@pytest.mark.parametrize(
    ("name", "value"),
    [("retrieval_max_distance", 0), ("retrieval_max_distance", 2.1), ("generation_temperature", -1), ("generation_max_tokens", 0)],
)
def test_invalid_answering_settings_are_rejected(name: str, value: float) -> None:
    with pytest.raises(ValidationError, match=name):
        Settings(jwt_secret="x" * 32, **{name: value})
