"""Workspace helpers: active dataset, timestamps, audit log, background-task registry."""

import asyncio
import uuid
from datetime import datetime, timezone

from lib.db import db

_tasks: set[asyncio.Task] = set()


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def new_id() -> str:
    return str(uuid.uuid4())


def spawn(coro) -> None:
    """Fire-and-forget with a strong reference so the task is not garbage-collected."""
    task = asyncio.create_task(coro)
    _tasks.add(task)
    task.add_done_callback(_tasks.discard)


async def get_active_dataset_id() -> str | None:
    doc = await db.settings.find_one({"key": "active_dataset"})
    if doc:
        ds = await db.datasets.find_one({"id": doc["value"], "status": "ready"}, {"id": 1})
        if ds:
            return ds["id"]
    ds = await db.datasets.find_one({"status": "ready"}, {"id": 1}, sort=[("created_at", -1)])
    return ds["id"] if ds else None


async def set_active_dataset(dataset_id: str) -> None:
    await db.settings.update_one({"key": "active_dataset"}, {"$set": {"value": dataset_id}}, upsert=True)


async def audit(action: str, entity: str, entity_id: str, actor: str, detail: str) -> None:
    await db.audit_log.insert_one({
        "id": new_id(), "action": action, "entity": entity, "entity_id": entity_id,
        "actor": actor, "detail": detail, "created_at": now_iso(),
    })
