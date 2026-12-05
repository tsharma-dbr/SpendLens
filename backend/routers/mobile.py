"""The mobile workbench is delivered only after workspace membership is checked."""

from pathlib import Path

from fastapi import APIRouter, Depends, Response

from lib.auth import current_member

router = APIRouter()
WORKBENCH = Path(__file__).resolve().parents[1] / "resources" / "mobile-workspace.html"


@router.get("/mobile/workspace")
def mobile_workspace(response: Response, member: dict = Depends(current_member)):
    response.headers["Cache-Control"] = "private, no-store"
    response.headers["Vary"] = "Authorization, Cookie"
    return {"html": WORKBENCH.read_text(encoding="utf-8")}
