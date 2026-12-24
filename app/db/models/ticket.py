"""Support tickets, which stay private drafts until their owner confirms them."""

from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base


class Ticket(Base):
    """A ticket drafted from a conversation and confirmed by a person."""

    __tablename__ = "tickets"
    __table_args__ = (
        CheckConstraint("status IN ('draft', 'created')", name="ticket_status_check"),
        CheckConstraint(
            "category IN ('account', 'hardware', 'software', 'network', 'security', 'other')",
            name="ticket_category_check",
        ),
        CheckConstraint("priority IN ('low', 'medium', 'high')", name="ticket_priority_check"),
        CheckConstraint("(status = 'created') = (confirmed_at IS NOT NULL)", name="ticket_confirmation_check"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    title: Mapped[str] = mapped_column(String(120), nullable=False)
    description: Mapped[str] = mapped_column(Text(), nullable=False)
    category: Mapped[str] = mapped_column(String(16), nullable=False)
    priority: Mapped[str] = mapped_column(String(16), nullable=False)
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="draft", server_default="draft")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    confirmed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    requester: Mapped["User"] = relationship()
