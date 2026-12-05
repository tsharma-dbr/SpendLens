"""Signed-in person and the admin-only Users page."""

import os
from pathlib import Path

import requests
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse
from pydantic import BaseModel, ConfigDict, EmailStr

from lib.auth import IN_ENV, RANK, ROLES, current_member, effective_role, owner_emails, require_role
from lib.db import db
from models.schemas import Member, RoleIn, UserList

router = APIRouter()


class MemberInvitation(BaseModel):
    model_config = ConfigDict(extra="forbid")
    email: EmailStr


@router.post("/users/invitations", status_code=201)
def invite_member(body: MemberInvitation, admin: dict = Depends(require_role("admin"))):
    email = str(body.email).strip().casefold()
    if email in owner_emails():
        raise HTTPException(409, "This address is configured as a workspace owner.")
    secret = os.environ.get("CLERK_SECRET_KEY")
    if not secret:
        raise HTTPException(503, "Invitations are unavailable until Clerk is configured.")
    try:
        result = requests.post(
            "https://api.clerk.com/v1/invitations",
            headers={"Authorization": f"Bearer {secret}"},
            json={"email_address": email, "notify": True, "ignore_existing": False,
                  "public_metadata": {"spendlens_onboarding": "member_invitation"}},
            timeout=10, allow_redirects=False,
        )
    except requests.RequestException:
        raise HTTPException(503, "Delivery is unconfirmed. Check invitations in Clerk before retrying.")
    if result.status_code == 429:
        raise HTTPException(429, "Clerk is limiting invitations. Try again later.")
    if result.status_code in (400, 409, 422):
        raise HTTPException(409, "Clerk declined the invitation. Check the address, existing accounts and pending invitations.")
    if result.status_code not in (200, 201):
        raise HTTPException(502, "Clerk did not confirm the invitation. Check Clerk before retrying.")
    return {"status": "invited", "role": "member"}


def _member(d: dict) -> Member:
    return Member(user_id=d["user_id"], email=d.get("email", ""), name=d.get("name", ""),
                  role=effective_role(d.get("role")), created_at=d.get("created_at"))


@router.get("/me", response_model=Member)
async def me(member: dict = Depends(current_member)):
    return _member(member)


@router.get("/capstone/submission.zip", response_class=FileResponse)
def submission_package(member: dict = Depends(current_member)):
    location = os.environ.get("SPENDLENS_SUBMISSION_ZIP")
    if not location or not Path(location).is_file():
        raise HTTPException(503, "The current capstone ZIP has not been configured on this server.")
    return FileResponse(location, filename=Path(location).name, media_type="application/zip",
                        headers={"Cache-Control": "private, no-store", "Vary": "Authorization, Cookie"})


@router.get("/users", response_model=UserList)
async def list_users(admin: dict = Depends(require_role("admin"))):
    people = await db.users.find(IN_ENV, {"_id": 0}).sort("created_at", 1).to_list(1000)
    return UserList(roles=[r for r in ROLES if RANK[r] <= RANK[admin["role"]]], users=[_member(p) for p in people])


@router.patch("/users/{user_id}/role", response_model=Member)
async def set_role(user_id: str, body: RoleIn, admin: dict = Depends(require_role("admin"))):
    if body.role not in ROLES or RANK[body.role] > RANK[admin["role"]]:
        raise HTTPException(status_code=403, detail="Not allowed")
    target = await db.users.find_one({"user_id": user_id, **IN_ENV}, {"_id": 0})
    if target is None:
        raise HTTPException(status_code=404, detail="Not found")
    if (effective_role(target.get("role")) == "admin" and body.role != "admin"
            and await db.users.count_documents({"role": "admin", **IN_ENV}) <= 1):
        raise HTTPException(status_code=409, detail="Keep at least one admin")
    await db.users.update_one({"user_id": user_id, **IN_ENV}, {"$set": {"role": body.role}})
    return _member({**target, "role": body.role})
