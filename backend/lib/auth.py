"""Roles for the shared SpendLens workspace. Identity comes from Clerk; each person's role is
stored in the app's own `users` collection and read from the database on every request."""

import os

import requests
from fastapi import Depends, HTTPException, Request
from pymongo import ReturnDocument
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
IN_ENV = {"env": {"$in": [ENV, None]}}
TEST_SUFFIX = "+clerk_test@example.com"  # automated test accounts never claim the first-admin seat


def effective_role(role) -> str:
    role = RETIRED_ROLES.get(role, role)
    return role if role in ROLES else DEFAULT_ROLE


async def move_retired_roles() -> None:
    for old, new in RETIRED_ROLES.items():
        await db.users.update_many({"role": old}, {"$set": {"role": new}})


def _clerk_profile(user_id: str) -> dict:
    """One Clerk lookup on first sign-in (never per request): name, email, admin-by-verified-email."""
    admins = {e.strip().lower() for e in os.environ.get("ADMIN_EMAIL", "").split(",") if e.strip()}
    r = requests.get(f"https://api.clerk.com/v1/users/{user_id}", timeout=10,
                     headers={"Authorization": f"Bearer {os.environ['CLERK_SECRET_KEY']}", "User-Agent": "emergent-app"})
    r.raise_for_status()
    u = r.json()
    emails = u.get("email_addresses") or []
    primary = next((e["email_address"] for e in emails if e.get("id") == u.get("primary_email_address_id")),
                   emails[0]["email_address"] if emails else "")
    is_admin = any(e["email_address"].lower() in admins and (e.get("verification") or {}).get("status") == "verified"
                   for e in emails)
    name = " ".join(p for p in [u.get("first_name"), u.get("last_name")] if p) or primary.split("@")[0]
    return {"email": primary, "name": name, "is_admin": is_admin}


async def current_member(request: Request, user: dict = Depends(require_user)) -> dict:
    uid = user["user_id"]
    member = await db.users.find_one({"user_id": uid}, {"_id": 0})
    if member is None or not member.get("role"):  # first sign-in, or a user from before roles existed
        prof = await run_in_threadpool(_clerk_profile, uid)
        role = "admin" if prof["is_admin"] else DEFAULT_ROLE
        # No ADMIN_EMAIL chosen yet: the first person to sign in to this environment becomes its admin.
        if (role != "admin" and not os.environ.get("ADMIN_EMAIL", "").strip()
                and not prof["email"].lower().endswith(TEST_SUFFIX)
                and await db.users.count_documents({"role": "admin", **IN_ENV, "email": {"$not": {"$regex": "clerk_test@"}}}) == 0):
            role = "admin"
        await db.users.update_one({"user_id": uid, "role": {"$in": [None, ""]}}, {"$set": {"role": role}})
        member = await db.users.find_one_and_update(
            {"user_id": uid},
            {"$setOnInsert": {"user_id": uid, "role": role, "email": prof["email"], "name": prof["name"],
                              "created_at": now_iso()}},
            upsert=True, projection={"_id": 0}, return_document=ReturnDocument.AFTER)
    if member.get("env") != ENV:
        await db.users.update_one({"user_id": uid}, {"$set": {"env": ENV}})
    member = {**member, "env": ENV, "role": effective_role(member["role"])}
    request.state.member = member  # lets rate limits key on the signed-in person, not a spoofable header
    return member


def require_role(*roles: str):
    async def check(member: dict = Depends(current_member)) -> dict:
        if member["role"] not in roles:
            raise HTTPException(status_code=403, detail="Only an admin can do this")
        return member
    return check
