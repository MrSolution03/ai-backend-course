"""Owner tasks: python -m app.cli seed-demo | remove-demo | reset-password EMAIL"""

import argparse
import getpass
from datetime import UTC, datetime, timedelta

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.content import load_course
from app.db import get_engine
from app.models import AuthSession, LessonProgress, MilestoneProgress, User
from app.security import hash_password

DEMO_EMAIL = "demo@example.com"
DEMO_PASSWORD = "demo-learner-password"  # noqa: S105 - public on purpose, development only


def seed_demo(db: Session) -> None:
    if get_settings().is_production:
        raise SystemExit("Refused: the demo account has a public password.")
    db.execute(delete(User).where(User.is_demo))
    user = User(
        email=DEMO_EMAIL,
        display_name="Demo learner",
        password_hash=hash_password(DEMO_PASSWORD),
        is_demo=True,
    )
    db.add(user)
    db.flush()
    demo = load_course(get_settings().content_dir)["demo"]
    now = datetime.now(UTC)
    for table, rows in ((LessonProgress, demo["lessons"]), (MilestoneProgress, demo["milestones"])):
        for row in rows:
            values = dict(row)
            when = now - timedelta(days=values.pop("days_ago"))
            done = values.pop("completed")
            db.add(
                table(
                    user_id=user.id, updated_at=when, completed_at=when if done else None, **values
                )
            )
    db.commit()
    print(f"Demo account ready: {DEMO_EMAIL} / {DEMO_PASSWORD}")


def remove_demo(db: Session) -> None:
    removed = db.execute(delete(User).where(User.is_demo)).rowcount
    db.commit()
    print(f"Demo accounts removed: {removed}")


def reset_password(db: Session, email: str) -> None:
    user = db.scalar(select(User).where(User.email == email.strip().lower()))
    if user is None:
        raise SystemExit("No account has that email.")
    password = getpass.getpass("New password (12 characters or more): ")
    if len(password) < 12:
        raise SystemExit("Too short. Nothing was changed.")
    user.password_hash = hash_password(password)
    db.execute(delete(AuthSession).where(AuthSession.user_id == user.id))
    db.commit()
    print("Password changed. The account is signed out on every device.")


def main() -> None:
    parser = argparse.ArgumentParser(prog="python -m app.cli")
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("seed-demo", help="create the demo account with sample progress")
    commands.add_parser("remove-demo", help="delete the demo account")
    reset = commands.add_parser("reset-password", help="set a new password for an account")
    reset.add_argument("email")
    args = parser.parse_args()
    if not get_settings().accounts_enabled:
        raise SystemExit("DATABASE_URL is not set.")
    with Session(get_engine()) as db:
        if args.command == "seed-demo":
            seed_demo(db)
        elif args.command == "remove-demo":
            remove_demo(db)
        else:
            reset_password(db, args.email)


if __name__ == "__main__":
    main()
