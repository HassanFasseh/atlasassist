"""Ticket drafts, their privacy, and the human confirmation step."""

import json

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.exc import IntegrityError

from app import generation, tickets
from app.db.models import Ticket
from app.db.session import SessionLocal
from app.generation import OllamaGenerationError
from app.main import app
from tests.test_shared_documents import _account

client = TestClient(app)
CONTENT = {
    "title": "Imprimante hors ligne",
    "description": "Messages de l'employé :\n- Mon imprimante ne répond plus",
    "category": "hardware",
    "priority": "medium",
}
PROPOSAL = {
    "title": CONTENT["title"],
    "category": "hardware",
    "work_blocked": False,
    "security_incident": False,
}


@pytest.fixture
def model(monkeypatch: pytest.MonkeyPatch) -> dict:
    """Replace the model; `reply` is what it returns and `prompt` what it received."""

    state: dict = {"reply": json.dumps(PROPOSAL)}

    def generate(system: str, user: str, *, response_format) -> str:
        state.update(prompt=user, schema=response_format)
        if isinstance(state["reply"], Exception):
            raise state["reply"]
        return state["reply"]

    monkeypatch.setattr(tickets, "generate_answer", generate)
    return state


def _conversation(headers: dict[str, str], *messages: tuple[str, str]) -> int:
    session_id = client.post("/chat/sessions", headers=headers).json()["id"]
    for role, content in messages or [("user", "Mon imprimante ne répond plus")]:
        response = client.post(
            f"/chat/sessions/{session_id}/messages", json={"role": role, "content": content}, headers=headers
        )
        assert response.status_code == 201
    return session_id


def _draft(headers: dict[str, str], session_id: int | None = None):
    session_id = _conversation(headers) if session_id is None else session_id
    return client.post("/tickets/drafts", json={"session_id": session_id}, headers=headers)


def _ids(headers: dict[str, str]) -> list[int]:
    return [ticket["id"] for ticket in client.get("/tickets", headers=headers).json()]


def test_draft_is_private_until_its_owner_confirms_it(model) -> None:
    employee, colleague, technician = _account(), _account(), _account("technician")
    response = _draft(employee)

    assert response.status_code == 201
    draft = response.json()
    assert {name: draft[name] for name in CONTENT} == CONTENT
    assert (draft["status"], draft["confirmed_at"], draft["is_mine"]) == ("draft", None, True)
    assert (_ids(employee), _ids(colleague), _ids(technician)) == ([draft["id"]], [], [])

    reviewed = {**CONTENT, "title": "Imprimante du 2e étage hors ligne", "priority": "high"}
    confirmed = client.post(f"/tickets/{draft['id']}/confirm", json=reviewed, headers=employee).json()

    assert confirmed["status"] == "created" and confirmed["confirmed_at"]
    assert {name: confirmed[name] for name in CONTENT} == reviewed
    assert (_ids(colleague), _ids(technician)) == ([], [draft["id"]])
    assert client.get("/tickets", headers=technician).json()[0]["is_mine"] is False


@pytest.mark.parametrize(("method", "path"), [("PUT", ""), ("POST", "/confirm"), ("DELETE", "")])
def test_only_the_owner_acts_on_a_draft_and_only_once_created(model, method: str, path: str) -> None:
    employee, technician = _account(), _account("technician")
    url = f"/tickets/{_draft(employee).json()['id']}"
    body = {} if method == "DELETE" else {"json": CONTENT}

    assert client.request(method, url + path, headers=technician, **body).status_code == 404
    assert client.request(method, url + path, **body).status_code == 401
    assert client.post(f"{url}/confirm", json=CONTENT, headers=employee).status_code == 200
    assert client.request(method, url + path, headers=employee, **body).status_code == 409


def test_owner_edits_and_discards_a_draft(model) -> None:
    employee = _account()
    url = f"/tickets/{_draft(employee).json()['id']}"

    assert client.put(url, json={**CONTENT, "title": "  Autre titre "}, headers=employee).json()["title"] == "Autre titre"
    assert client.delete(url, headers=employee).status_code == 204
    assert _ids(employee) == []


@pytest.mark.parametrize(
    "change",
    [{"title": " "}, {"title": "x" * 121}, {"description": ""}, {"category": "pizza"}, {"priority": "urgent"}, {"status": "created"}],
)
def test_invalid_review_is_rejected_and_creates_nothing(model, change: dict) -> None:
    employee = _account()
    url = f"/tickets/{_draft(employee).json()['id']}"

    assert client.post(f"{url}/confirm", json={**CONTENT, **change}, headers=employee).status_code == 422
    assert client.get("/tickets", headers=employee).json()[0]["status"] == "draft"


def test_drafting_needs_an_owned_conversation_with_a_question(model) -> None:
    employee, colleague = _account(), _account()
    empty = client.post("/chat/sessions", headers=employee).json()["id"]

    assert _draft(employee, empty).status_code == 422
    assert _draft(colleague, _conversation(employee)).status_code == 404
    assert "prompt" not in model


@pytest.mark.parametrize(
    "reply", ["not json", "{}", json.dumps({**PROPOSAL, "category": "pizza"}), json.dumps({**PROPOSAL, "title": " "}), OllamaGenerationError("offline")]
)
def test_unusable_model_reply_saves_no_draft(model, reply) -> None:
    model["reply"] = reply
    employee = _account()

    assert _draft(employee).status_code == 502
    assert _ids(employee) == []


def test_prompt_is_bounded_and_uses_the_language_of_the_last_question(model) -> None:
    messages = [("user", f"question {index}") for index in range(9)] + [("user", "x" * 5000)]
    tickets.draft_ticket([*messages, ("assistant", "not sent to the model"), ("user", "الطابعة لا تعمل")])

    assert "question 3" not in model["prompt"] and "question 8" in model["prompt"]
    assert "not sent" not in model["prompt"]
    assert model["prompt"].count("x") == tickets.MAX_MESSAGE_CHARS
    assert model["prompt"].endswith("in Arabic.")
    assert set(model["schema"]["required"]) == set(PROPOSAL)


def test_description_only_repeats_the_conversation(model) -> None:
    draft = tickets.draft_ticket(
        [("user", "L'imprimante est bloquée"), ("assistant", "ancienne"), ("user", "Et maintenant ?"), ("assistant", "Redémarrez-la [1]")]
    )

    assert draft.description == (
        "Messages de l'employé :\n- L'imprimante est bloquée\n- Et maintenant ?\n\n"
        "Dernière réponse d'AtlasAssist :\nRedémarrez-la [1]"
    )


@pytest.mark.parametrize(
    ("flags", "priority"),
    [
        ({"work_blocked": True}, "high"),
        ({"security_incident": True}, "high"),
        ({}, "medium"),
    ],
)
def test_priority_follows_the_reported_impact(model, flags: dict, priority: str) -> None:
    model["reply"] = json.dumps({**PROPOSAL, **flags})

    assert tickets.draft_ticket([("user", "Bonjour")]).priority == priority


@pytest.mark.parametrize(
    "text",
    [
        "Mon mot de passe est S3cret!",
        "mot de passe : S3cret!",
        "mdp=S3cret!",
        "my password is S3cret! and it fails",
        "Password for SAP: 'S3cret!'",
        "lmot de passe dyali howa S3cret!",
        "كلمة المرور هي S3cret!",
        "كلمة السر: S3cret!",
    ],
)
def test_passwords_reach_neither_the_model_nor_the_draft(model, text: str) -> None:
    draft = tickets.draft_ticket([("user", text)])

    assert "S3cret" not in model["prompt"] + draft.description
    assert "[***]" in draft.description


@pytest.mark.parametrize(
    "text", ["J'ai oublié mon mot de passe Ubuntu", "How do I reset my password?", "Le mot de passe a expiré hier"]
)
def test_ordinary_password_questions_are_unchanged(text: str) -> None:
    assert tickets.redact_secrets(text) == text


def test_response_format_is_sent_only_when_requested(monkeypatch: pytest.MonkeyPatch) -> None:
    sent: list[dict] = []

    class FakeResponse:
        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def read(self) -> bytes:
            return b'{"message": {"content": "{}"}}'

    monkeypatch.setattr(
        generation, "urlopen", lambda request, timeout: sent.append(json.loads(request.data)) or FakeResponse()
    )
    generation.generate_answer("system", "user")
    generation.generate_answer("system", "user", response_format={"type": "object"})

    assert "format" not in sent[0]
    assert sent[1]["format"] == {"type": "object"}


def test_database_refuses_a_created_ticket_without_confirmation(model) -> None:
    ticket_id = _draft(_account()).json()["id"]
    with SessionLocal() as session:
        session.get(Ticket, ticket_id).status = "created"
        with pytest.raises(IntegrityError, match="ticket_confirmation_check"):
            session.commit()
