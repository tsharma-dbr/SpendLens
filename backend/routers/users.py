"""Signed-in person and the admin-only Users page."""

from fastapi import APIRouter, Depends, HTTPException

from lib.auth import IN_ENV, RANK, ROLES, current_member, effective_role, require_role
from lib.db import db
from models.schemas import Member, RoleIn, UserList

router = APIRouter()


def _member(d: dict) -> Member:
    return Member(user_id=d["user_id"], email=d.get("email", ""), name=d.get("name", ""),
                  role=effective_role(d.get("role")), created_at=d.get("created_at"))


@router.get("/me", response_model=Member)
async def me(member: dict = Depends(current_member)):
    return _member(member)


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
    await db.users.update_one({"user_id": user_id}, {"$set": {"role": body.role}})
    return _member({**target, "role": body.role})
