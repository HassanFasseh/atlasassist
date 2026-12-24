"""Ticket drafts and their confirmation by the person who asked for them."""

from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy import func, or_
from sqlalchemy.orm import Session, joinedload

from app.api.chat import owned_session
from app.auth.dependencies import get_current_user
from app.db.models import ChatMessage, Ticket, User
from app.db.models.user import ROLE_TECHNICIAN
from app.db.session import get_db
from app.generation import OllamaGenerationError
from app.tickets import MAX_MESSAGES, TicketContent, draft_ticket

router = APIRouter(prefix="/tickets", tags=["tickets"])


class TicketDraftRequest(BaseModel):
    """The owned conversation to summarize."""

    session_id: int


class TicketResponse(BaseModel):
    """Public representation of a draft or a created ticket."""

    id: int
    title: str
    description: str
    category: str
    priority: str
    status: Literal["draft", "created"]
    created_at: datetime
    confirmed_at: datetime | None
    requester_email: str
    is_mine: bool


def _response(ticket: Ticket, current_user: User) -> TicketResponse:
    return TicketResponse(
        id=ticket.id,
        title=ticket.title,
        description=ticket.description,
        category=ticket.category,
        priority=ticket.priority,
        status=ticket.status,
        created_at=ticket.created_at,
        confirmed_at=ticket.confirmed_at,
        requester_email=ticket.requester.email,
        is_mine=ticket.user_id == current_user.id,
    )


def _own_draft(session: Session, current_user: User, ticket_id: int) -> Ticket:
    """Lock an owned draft; a created ticket can no longer be changed."""

    ticket = (
        session.query(Ticket).filter_by(id=ticket_id, user_id=current_user.id).with_for_update().one_or_none()
    )
    if ticket is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Ticket not found")
    if ticket.status != "draft":
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Ticket is already created")
    return ticket


@router.post("/drafts", response_model=TicketResponse, status_code=status.HTTP_201_CREATED)
def create_draft(
    request: TicketDraftRequest,
    current_user: Annotated[User, Depends(get_current_user)],
    session: Annotated[Session, Depends(get_db)],
) -> TicketResponse:
    """Draft a ticket from an owned conversation, visible only to its owner."""

    chat_session = owned_session(session, current_user, request.session_id)
    messages = (
        session.query(ChatMessage.role, ChatMessage.content)
        .filter_by(session_id=chat_session.id)
        .order_by(ChatMessage.id.asc())
        .all()
    )
    if not any(role == "user" for role, _ in messages[-MAX_MESSAGES:]):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Ask a question before drafting a ticket"
        )
    try:
        content = draft_ticket([(role, text) for role, text in messages])
    except OllamaGenerationError as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="Ticket drafting failed") from exc

    ticket = Ticket(user_id=current_user.id, **content.model_dump())
    session.add(ticket)
    session.commit()
    return _response(ticket, current_user)


@router.get("", response_model=list[TicketResponse])
def list_tickets(
    current_user: Annotated[User, Depends(get_current_user)],
    session: Annotated[Session, Depends(get_db)],
) -> list[TicketResponse]:
    """List the user's own tickets; technicians also see every created ticket."""

    visible = Ticket.user_id == current_user.id
    if current_user.role == ROLE_TECHNICIAN:
        visible = or_(visible, Ticket.status == "created")
    tickets = (
        session.query(Ticket).options(joinedload(Ticket.requester)).filter(visible).order_by(Ticket.id.desc()).all()
    )
    return [_response(ticket, current_user) for ticket in tickets]


@router.put("/{ticket_id}", response_model=TicketResponse)
def update_draft(
    ticket_id: int,
    content: TicketContent,
    current_user: Annotated[User, Depends(get_current_user)],
    session: Annotated[Session, Depends(get_db)],
) -> TicketResponse:
    """Save the owner's corrections to a draft."""

    ticket = _own_draft(session, current_user, ticket_id)
    for name, value in content.model_dump().items():
        setattr(ticket, name, value)
    session.commit()
    return _response(ticket, current_user)


@router.post("/{ticket_id}/confirm", response_model=TicketResponse)
def confirm_draft(
    ticket_id: int,
    content: TicketContent,
    current_user: Annotated[User, Depends(get_current_user)],
    session: Annotated[Session, Depends(get_db)],
) -> TicketResponse:
    """Create the ticket with exactly the content its owner reviewed and sent."""

    ticket = _own_draft(session, current_user, ticket_id)
    for name, value in content.model_dump().items():
        setattr(ticket, name, value)
    ticket.status = "created"
    ticket.confirmed_at = func.now()
    session.commit()
    return _response(ticket, current_user)


@router.delete("/{ticket_id}", status_code=status.HTTP_204_NO_CONTENT)
def discard_draft(
    ticket_id: int,
    current_user: Annotated[User, Depends(get_current_user)],
    session: Annotated[Session, Depends(get_db)],
) -> None:
    """Discard a draft without creating a ticket."""

    session.delete(_own_draft(session, current_user, ticket_id))
    session.commit()


__all__ = ["router"]
