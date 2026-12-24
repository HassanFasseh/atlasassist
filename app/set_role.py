"""Assign a role to an existing account: python -m app.set_role EMAIL ROLE."""

import argparse
import sys

from app.db.models import User
from app.db.models.user import ROLES
from app.db.session import SessionLocal


def main(argv: list[str] | None = None) -> int:
    """Update one account and return a process exit code."""

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("email")
    parser.add_argument("role", choices=ROLES)
    args = parser.parse_args(argv)

    with SessionLocal() as session:
        user = session.query(User).filter_by(email=args.email.strip().lower()).one_or_none()
        if user is None:
            print("No account exists with this email", file=sys.stderr)
            return 1
        user.role = args.role
        session.commit()
    print(f"Role set to {args.role}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
