"""Shared Mongo handle — import `client`/`db` from here (server.py, routers, seed.py)."""

import logging
import os
from pathlib import Path

from dotenv import load_dotenv
from motor.motor_asyncio import AsyncIOMotorClient
from pymongo import ASCENDING, DESCENDING, IndexModel

load_dotenv(Path(__file__).parent.parent / ".env")

mongo_url = os.environ["MONGO_URL"]
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ["DB_NAME"]]

logger = logging.getLogger(__name__)

# One entry per collection: every field a route filters, sorts, or dedupes on. Applied by ensure_indexes() at startup.
INDEXES: dict[str, list[IndexModel]] = {
    "status_checks": [IndexModel([("timestamp", DESCENDING)], name="timestamp_desc")],
    "transactions": [
        IndexModel([("dataset_id", ASCENDING), ("date", DESCENDING)], name="ds_date"),
        IndexModel([("dataset_id", ASCENDING), ("amount", DESCENDING)], name="ds_amount"),
        IndexModel([("dataset_id", ASCENDING), ("vendor", ASCENDING), ("date", DESCENDING)], name="ds_vendor_date"),
        IndexModel([("dataset_id", ASCENDING), ("category", ASCENDING), ("date", DESCENDING)], name="ds_cat_date"),
        IndexModel([("dataset_id", ASCENDING), ("department", ASCENDING), ("date", DESCENDING)], name="ds_dept_date"),
    ],
    "datasets": [IndexModel([("id", ASCENDING)], name="id", unique=True)],
    "jobs": [IndexModel([("id", ASCENDING)], name="id", unique=True)],
    "anomalies": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("dataset_id", ASCENDING), ("amount_at_stake", DESCENDING)], name="ds_stake"),
    ],
    "recommendations": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("created_at", DESCENDING)], name="created"),
    ],
    "audit_log": [IndexModel([("created_at", DESCENDING)], name="created")],
    "chat_messages": [IndexModel([("created_at", ASCENDING)], name="created")],
    "settings": [IndexModel([("key", ASCENDING)], name="key", unique=True)],
}


async def ensure_indexes() -> None:
    for collection, models in INDEXES.items():
        for model in models:  # one at a time so a bad spec skips only itself
            try:
                await db[collection].create_indexes([model])
            except Exception as exc:  # never block boot on an index; the log line names what to fix
                logger.error("ensure_indexes(%s.%s): %s", collection, model.document["name"], exc)
