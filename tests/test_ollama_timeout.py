"""The configured timeout must reach both Ollama calls, so cold starts can finish."""

import json

import pytest
from pydantic import ValidationError

from app.config import Settings, get_settings
from app.embeddings import generate_embedding
from app.generation import generate_answer


@pytest.mark.parametrize(
    ("module", "call", "body"),
    [
        ("app.embeddings", lambda: generate_embedding("text"), {"embeddings": [[0.0] * 1024]}),
        ("app.generation", lambda: generate_answer("system", "user"), {"message": {"content": "ok"}}),
    ],
)
def test_requests_use_configured_timeout(monkeypatch: pytest.MonkeyPatch, module, call, body) -> None:
    seen: list[float] = []

    class FakeResponse:
        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def read(self) -> bytes:
            return json.dumps(body).encode()

    def fake_urlopen(request, timeout):
        seen.append(timeout)
        return FakeResponse()

    monkeypatch.setattr(f"{module}.urlopen", fake_urlopen)
    monkeypatch.setattr(get_settings(), "ollama_timeout_seconds", 123.0)

    call()

    assert seen == [123.0]


@pytest.mark.parametrize("value", [0, -1, 3601])
def test_invalid_timeout_is_rejected(value: float) -> None:
    with pytest.raises(ValidationError, match="ollama_timeout_seconds"):
        Settings(jwt_secret="x" * 32, ollama_timeout_seconds=value)
