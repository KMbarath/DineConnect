"""Emit realtime events + persist notifications (kept in one place)."""
import uuid

from sqlalchemy.orm import Session

from app.models import Notification
from app.websocket.manager import hub


def staff(db: Session, restaurant_id: uuid.UUID, event: str, data: dict, title: str | None = None, body: str | None = None):
    if title:
        db.add(Notification(restaurant_id=restaurant_id, audience="staff", type=event, title=title, body=body, payload=data))
    hub.publish(f"staff:{restaurant_id}", event, {**data, "title": title, "body": body})


def session(db: Session, restaurant_id: uuid.UUID, session_id: uuid.UUID, event: str, data: dict, title: str | None = None, body: str | None = None):
    if title:
        db.add(Notification(restaurant_id=restaurant_id, audience="session", session_id=session_id, type=event, title=title, body=body, payload=data))
    hub.publish(f"sess:{session_id}", event, {**data, "title": title, "body": body})


def audit(db: Session, action: str, *, restaurant_id=None, actor_type="system", actor_id=None, entity=None, entity_id=None, meta=None, ip=None):
    from app.models import AuditLog

    db.add(AuditLog(restaurant_id=restaurant_id, actor_type=actor_type, actor_id=actor_id, action=action,
                    entity=entity, entity_id=str(entity_id) if entity_id else None, meta=meta, ip=ip))
