"""Initial user database model."""

from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base

ROLE_EMPLOYEE = "employee"
ROLE_TECHNICIAN = "technician"
ROLES = (ROLE_EMPLOYEE, ROLE_TECHNICIAN)


class User(Base):
    """Minimal identity record reserved for the M3 authentication milestone."""

    __tablename__ = "users"
    __table_args__ = (
        CheckConstraint("role IN ('employee', 'technician')", name="user_role_check"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(320), unique=True, nullable=False)
    password_hash: Mapped[str | None] = mapped_column(String(255), nullable=True)
    role: Mapped[str] = mapped_column(
        String(16), nullable=False, default=ROLE_EMPLOYEE, server_default=ROLE_EMPLOYEE
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )