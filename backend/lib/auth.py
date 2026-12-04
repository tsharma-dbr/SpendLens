"""Roles for the shared SpendLens workspace. Identity comes from Clerk; each person's role is
stored in the app's own `users` collection and read from the database on every request."""

import os

import requests
from fastapi import Depends, HTTPException, Request
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError
from starlette.concurrency import run_in_threadpool

try:
    from backend.clerk_auth import require_user
except ModuleNotFoundError:
    from clerk_auth import require_user
from lib.db import db
from lib.workspace import now_iso

# The role list is code, so every publish ships it to Live. Highest first; keep `admin`.
ROLES = ["admin", "member"]
DEFAULT_ROLE = "member"
RETIRED_ROLES: dict[str, str] = {}  # removed role -> role its people move to; keep entries
RANK = {r: len(ROLES) - i for i, r in enumerate(ROLES)}

# Which Clerk instance signed the person in: the first publish copies preview users into Live's database.
ENV = "live" if os.environ.get("CLERK_PUBLISHABLE_KEY", "").startswith("pk_live_") else "preview"
IN_ENV = {"env": ENV}


def owner_emails() -> set[str]:
    return {email.strip().casefold() for email in os.environ.get("ADMIN_EMAIL", "").split(",") if email.strip()}


def effective_role(role) -> str:
    role = RETIRED_ROLES.get(role, role)
    return role if role in ROLES else DEFAULT_ROLE


async def move_retired_roles() -> None:
    for old, new in RETIRED_ROLES.items():
        await db.users.update_many({"role": old}, {"$set": {"role": new}})


def _clerk_profile(user_id: str) -> dict:
    """One Clerk lookup on first sign-in (never per request): name, email, admin-by-verified-email."""
    admins = owner_emails()
    r = requests.get(f"https://api.clerk.com/v1/users/{user_id}", timeout=10,
                     headers={"Authorization": f"Bearer {os.environ['CLERK_SECRET_KEY']}", "User-Agent": "emergent-app"})
    r.raise_for_status()
    u = r.json()
    emails = u.get("email_addresses") or []
    primary = next((e["email_address"] for e in emails if e.get("id") == u.get("primary_email_address_id")),
                   emails[0]["email_address"] if emails else "")
    is_admin = any(e["email_address"].lower() in admins and (e.get("verification") or {}).get("status") == "verified"
                   for e in emails)
    if (u.get("public_metadata") or {}).get("spendlens_onboarding") == "member_invitation":
        is_admin = False
    name = " ".join(p for p in [u.get("first_name"), u.get("last_name")] if p) or primary.split("@")[0]
    return {"email": primary, "name": name, "is_admin": is_admin}


async def current_member(request: Request, user: dict = Depends(require_user)) -> dict:
    uid = user["user_id"]
    identity = {"user_id": uid, **IN_ENV}
    member = await db.users.find_one(identity, {"_id": 0})
    if member is None or not member.get("role"):  # first sign-in, or a user from before roles existed
        prof = await run_in_threadpool(_clerk_profile, uid)
        role = "admin" if prof["is_admin"] else DEFAULT_ROLE
        fields = {"role": role, "email": prof["email"], "name": prof["name"]}
        if member is not None:
            await db.users.update_one({**identity, "role": {"$in": [None, ""]}}, {"$set": fields})
        else:
            # Legacy rows have no environment. Recheck privilege against the current Clerk instance.
            await db.users.update_one({"user_id": uid, "env": None}, {"$set": {**fields, **IN_ENV}})
        try:
            member = await db.users.find_one_and_update(
                identity, {"$setOnInsert": {"_id": f"member:{ENV}:{uid}", **fields, "created_at": now_iso()}},
                upsert=True, projection={"_id": 0}, return_document=ReturnDocument.AFTER)
        except DuplicateKeyError:
            member = await db.users.find_one(identity, {"_id": 0})
    member = {**member, "role": effective_role(member["role"])}
    request.state.member = member  # lets rate limits key on the signed-in person, not a spoofable header
    return member


def require_role(*roles: str):
    async def check(member: dict = Depends(current_member)) -> dict:
        if member["role"] not in roles:
            raise HTTPException(status_code=403, detail="Only an admin can do this")
        return member
    return check
