"""Page-level citations from PDF extraction through chat history."""

import io

import pytest
from fastapi.testclient import TestClient
from pypdf import PdfReader, PdfWriter

from app.api import documents as documents_module
from app.chunking import chunk_page_range, chunk_text
from app.db.models import Chunk
from app.db.session import SessionLocal
from app.extraction import ExtractionError, extract_document
from app.main import app
from tests.test_chat_questions import _create_session, _headers, _register_and_login
from tests.test_extraction import _build_pdf_bytes

client = TestClient(app)
VECTOR = [1.0] + [0.0] * 1023


def _pdf(*pages: str) -> bytes:
    writer = PdfWriter()
    for text in pages:
        writer.add_page(PdfReader(io.BytesIO(_build_pdf_bytes(text))).pages[0])
    buffer = io.BytesIO()
    writer.write(buffer)
    return buffer.getvalue()


def test_page_starts_point_at_each_page() -> None:
    extracted = extract_document("application/pdf", _pdf("first page", "second page", "third page"))

    assert extracted.page_starts is not None
    assert [extracted.text[start:].split("\n")[0] for start in extracted.page_starts] == [
        "first page",
        "second page",
        "third page",
    ]


def test_pdf_without_text_is_rejected() -> None:
    with pytest.raises(ExtractionError, match="No extractable text"):
        extract_document("application/pdf", _pdf("", ""))


def test_non_pdf_has_no_pages() -> None:
    assert extract_document("text/plain", b"hello").page_starts is None


@pytest.mark.parametrize(("size", "overlap"), [(7, 0), (7, 3), (50, 10), (500, 0)])
def test_chunk_page_range_matches_character_owners(size: int, overlap: int) -> None:
    pages = ["a" * 12, "", "b" * 30, "c" * 5]
    text = "\n".join(pages)
    owners = [number for number, page in enumerate(pages, start=1) for _ in page + "\n"][: len(text)]
    starts, offset = [], 0
    for page in pages:
        starts.append(offset)
        offset += len(page) + 1

    for index, chunk in enumerate(chunk_text(text, chunk_size=size, overlap=overlap)):
        begin = index * (size - overlap)
        expected = (owners[begin], owners[begin + len(chunk) - 1])
        assert chunk_page_range(index, len(chunk), starts, chunk_size=size, overlap=overlap) == expected


def test_sources_with_pages_survive_in_history(monkeypatch: pytest.MonkeyPatch) -> None:
    def embed(session, document):
        for chunk in session.query(Chunk).filter_by(document_id=document.id):
            chunk.embedding = VECTOR

    monkeypatch.setattr(documents_module, "embed_document_chunks", embed)
    monkeypatch.setattr("app.retrieval.generate_embedding", lambda *args, **kwargs: VECTOR)
    monkeypatch.setattr("app.answering.generate_answer", lambda *args, **kwargs: "Open the portal [1]")
    token, _ = _register_and_login()
    headers = _headers(token)
    upload = client.post(
        "/documents",
        files={"file": ("vpn.pdf", _pdf("VPN guide", "Open the portal"), "application/pdf")},
        headers=headers,
    )
    assert upload.json()["status"] == "ready"
    messages_url = f"/chat/sessions/{_create_session(token)}/messages"

    answer = client.post(messages_url.replace("messages", "questions"), json={"question": "VPN?"}, headers=headers)
    source = answer.json()["sources"][0]
    assert (source["document_name"], source["page_start"], source["page_end"]) == ("vpn.pdf", 1, 2)
    assert source["excerpt"] == "VPN guide\nOpen the portal"

    user_message, assistant_message = client.get(messages_url, headers=headers).json()
    assert user_message["sources"] == []
    assert assistant_message["sources"] == [source]

    document_id = upload.json()["id"]
    assert client.delete(f"/documents/{document_id}", headers=headers).status_code == 204
    after_delete = client.get(messages_url, headers=headers).json()[1]["sources"]
    assert after_delete == [{**source, "excerpt": None}]


def test_migrated_columns_are_nullable_for_existing_rows() -> None:
    with SessionLocal() as session:
        columns = Chunk.__table__.columns
        assert columns["page_start"].nullable and columns["page_end"].nullable
        session.query(Chunk.page_start, Chunk.page_end).all()
