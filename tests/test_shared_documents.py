"""Roles, shared documents, and the boundary with private ones."""

import inspect

import pytest
from fastapi.testclient import TestClient

from app import set_role
from app.api import documents as documents_module
from app.db.models import Chunk
from app.main import app
from tests.test_chat_questions import _headers, _register_and_login

client = TestClient(app)
VECTOR = [1.0] + [0.0] * 1023


@pytest.fixture(autouse=True)
def storage_and_embeddings(monkeypatch: pytest.MonkeyPatch, tmp_path) -> None:
    def embed(session, document):
        for chunk in session.query(Chunk).filter_by(document_id=document.id):
            chunk.embedding = VECTOR

    monkeypatch.setattr(documents_module.settings, "document_storage_path", str(tmp_path))
    monkeypatch.setattr(documents_module, "embed_document_chunks", embed)
    monkeypatch.setattr("app.retrieval.generate_embedding", lambda *args, **kwargs: VECTOR)


def _account(role: str | None = None) -> dict[str, str]:
    headers = _headers(_register_and_login()[0])
    if role:
        email = client.get("/auth/me", headers=headers).json()["email"]
        assert set_role.main([email.upper(), role]) == 0
    return headers


def _upload(headers: dict[str, str], text: str, shared: bool | None = None):
    return client.post(
        "/documents",
        files={"file": (f"{text}.txt", text.encode(), "text/plain")},
        data={} if shared is None else {"shared": str(shared).lower()},
        headers=headers,
    )


def _retrieved(headers: dict[str, str]) -> set[str]:
    response = client.post("/retrieval", json={"query": "anything"}, headers=headers)
    assert response.status_code == 200
    return {result["chunk_text"] for result in response.json()["results"]}


def test_registration_cannot_choose_a_role() -> None:
    credentials = {"email": "attacker@example.com", "password": "long enough password"}
    response = client.post("/auth/register", json={**credentials, "role": "technician"})

    assert response.status_code == 201
    assert response.json()["role"] == "employee"


def test_employee_cannot_share() -> None:
    employee = _account()

    assert _upload(employee, "handbook", shared=True).status_code == 403
    assert client.get("/documents", headers=employee).json() == []


def test_everyone_reads_and_retrieves_shared_documents_only() -> None:
    technician, employee = _account("technician"), _account()
    shared = _upload(technician, "shared guide", shared=True).json()
    private = _upload(technician, "private note").json()
    assert (shared["is_shared"], private["is_shared"]) == (True, False)

    assert [item["id"] for item in client.get("/documents", headers=employee).json()] == [shared["id"]]
    assert client.get(f"/documents/{shared['id']}/text", headers=employee).json()["extracted_text"] == "shared guide"
    assert client.get(f"/documents/{private['id']}", headers=employee).status_code == 404
    assert client.get(f"/documents/{private['id']}/text", headers=employee).status_code == 404
    assert _retrieved(employee) == {"shared guide"}
    assert _retrieved(technician) == {"shared guide", "private note"}


def test_only_technicians_delete_others_shared_documents() -> None:
    technician, colleague, employee = _account("technician"), _account("technician"), _account()
    shared_id = _upload(technician, "shared guide", shared=True).json()["id"]
    employee_private_id = _upload(employee, "my note").json()["id"]

    assert client.delete(f"/documents/{shared_id}", headers=employee).status_code == 404
    assert client.delete(f"/documents/{employee_private_id}", headers=colleague).status_code == 404
    assert client.delete(f"/documents/{shared_id}", headers=colleague).status_code == 204
    assert _retrieved(employee) == {"my note"}


def test_set_role_rejects_unknown_account_and_role() -> None:
    assert set_role.main(["nobody@example.com", "technician"]) == 1
    with pytest.raises(SystemExit):
        set_role.main(["nobody@example.com", "admin"])


def test_upload_runs_outside_the_event_loop() -> None:
    assert not inspect.iscoroutinefunction(documents_module.create_document)
