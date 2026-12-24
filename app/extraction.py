"""Pure document text-extraction helpers for M5 step 1."""

from __future__ import annotations

import io
from dataclasses import dataclass

import docx
from pypdf import PdfReader
from pypdf.errors import PdfReadError

SUPPORTED_CONTENT_TYPES = {
    "application/pdf",
    "text/plain",
    "text/markdown",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
}


class ExtractionError(Exception):
    """Raised when text cannot be extracted from the provided document bytes."""


@dataclass(frozen=True)
class ExtractedDocument:
    """Extracted text and, for PDFs, the offset at which each page starts."""

    text: str
    page_starts: tuple[int, ...] | None = None


def _extract_plain_text(data: bytes) -> str:
    try:
        return data.decode("utf-8")
    except UnicodeDecodeError as exc:
        raise ExtractionError("Document is not valid UTF-8 text") from exc


def _extract_pdf(data: bytes) -> ExtractedDocument:
    try:
        reader = PdfReader(io.BytesIO(data))
        pages_text = [page.extract_text() or "" for page in reader.pages]
    except (PdfReadError, ValueError) as exc:
        raise ExtractionError("Failed to read PDF document") from exc
    if not any(page.strip() for page in pages_text):
        raise ExtractionError("No extractable text found in PDF; scanned documents require OCR")

    page_starts: list[int] = []
    offset = 0
    for page in pages_text:
        page_starts.append(offset)
        offset += len(page) + 1  # the newline joining pages
    return ExtractedDocument("\n".join(pages_text), tuple(page_starts))


def _extract_docx_text(data: bytes) -> str:
    try:
        document = docx.Document(io.BytesIO(data))
    except Exception as exc:
        raise ExtractionError("Failed to read DOCX document") from exc

    parts = [paragraph.text for paragraph in document.paragraphs]
    for table in document.tables:
        for row in table.rows:
            for cell in row.cells:
                parts.append(cell.text)
    return "\n".join(parts)


def extract_document(content_type: str, data: bytes) -> ExtractedDocument:
    """Extract text and page offsets from document bytes based on the MIME type."""

    if content_type in ("text/plain", "text/markdown"):
        return ExtractedDocument(_extract_plain_text(data))
    if content_type == "application/pdf":
        return _extract_pdf(data)
    if content_type == "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
        return ExtractedDocument(_extract_docx_text(data))

    raise ExtractionError(f"Unsupported content type for extraction: {content_type}")


def extract_text(content_type: str, data: bytes) -> str:
    """Extract plain text from document bytes based on the provided MIME type."""

    return extract_document(content_type, data).text
