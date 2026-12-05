"""Project profile links shared by signed-in workspace members."""
import json
import re
from pathlib import Path
from urllib.parse import parse_qs, quote, unquote, urlsplit

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from pymongo.errors import DuplicateKeyError

from lib.auth import ENV, current_member, require_role
from lib.db import db

router = APIRouter(prefix="/social-profiles")
HANDLE = r"[\w.-]+"
# Display name, accepted hostnames, public profile path.
PLATFORMS = {
    "github": ("GitHub", ("github.com",), r"[A-Za-z0-9-]+"),
    "linkedin": ("LinkedIn", ("linkedin.com", "in.linkedin.com"), rf"(?:in|company|school)/{HANDLE}"),
    "instagram": ("Instagram", ("instagram.com",), HANDLE),
    "facebook": ("Facebook", ("facebook.com", "m.facebook.com"), rf"(?:people/{HANDLE}/[0-9]+|{HANDLE})"),
    "x": ("X", ("x.com", "twitter.com"), r"[A-Za-z0-9_]+"),
    "youtube": ("YouTube", ("youtube.com", "m.youtube.com"), rf"(?:@{HANDLE}|(?:channel|c|user)/{HANDLE})"),
    "discord": ("Discord", ("discord.com", "discord.gg"), r"(?:users/[0-9]+|channels/[0-9]+(?:/[0-9]+)?|invite/[A-Za-z0-9-]+)"),
    "slack": ("Slack", ("app.slack.com",), r"(?:team/[A-Z0-9]+|client/[A-Z0-9]+(?:/[A-Z0-9]+)?)"),
}
DEFAULTS_FILE = Path(__file__).resolve().parents[1] / "resources" / "social_profiles.json"


class Profile(BaseModel):
    platform: str
    label: str
    url: str | None


class ProfileURL(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    url: str = Field(min_length=1, max_length=2048)


def platform_info(platform: str):
    if platform not in PLATFORMS:
        raise HTTPException(404, "Unknown social platform.")
    return PLATFORMS[platform]


def profile_url(platform: str, value: str) -> str:
    label, hosts, pattern = platform_info(platform)
    invalid = HTTPException(422, f"Enter a public HTTPS profile URL for {label}.")
    if any(ord(c) < 32 for c in value) or "\\" in value:
        raise invalid
    try:
        parts = urlsplit(value)
    except ValueError:
        raise invalid from None
    host = parts.netloc.lower().removeprefix("www.")
    slack_workspace = platform == "slack" and re.fullmatch(r"[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.slack\.com", host)
    if parts.scheme != "https" or (host not in hosts and not slack_workspace):
        raise invalid
    path = unquote(parts.path.removeprefix("/").removesuffix("/"))
    if platform == "slack" and slack_workspace:
        if host in ("www.slack.com", "join.slack.com", "api.slack.com"):
            raise invalid
        if not path and host != "app.slack.com":
            return f"https://{host}/"
    if platform == "discord" and host == "discord.gg":
        if not re.fullmatch(r"[A-Za-z0-9-]+", path):
            raise invalid
        return f"https://discord.gg/{path}"
    if platform == "facebook" and path == "profile.php":
        ids = parse_qs(parts.query).get("id", [])
        if len(ids) == 1 and re.fullmatch(r"[0-9]+", ids[0]):
            return f"https://facebook.com/profile.php?id={ids[0]}"
        raise invalid
    if not re.fullmatch(pattern, path) or any(segment in ("", ".", "..") for segment in path.split("/")):
        raise invalid
    canonical_host = host if platform == "slack" else hosts[0]
    return f"https://{canonical_host}/{quote(path, safe='/@._-')}"


with DEFAULTS_FILE.open(encoding="utf-8") as defaults_file:
    DEFAULTS = {p: profile_url(p, url) for p, url in json.load(defaults_file).items()}


def setting_key(platform: str) -> str:
    return f"social-profile:{ENV}:{platform}"


@router.get("", response_model=list[Profile])
async def list_profiles(member: dict = Depends(current_member)):
    keys = {setting_key(platform): platform for platform in PLATFORMS}
    rows = await db.settings.find({"key": {"$in": list(keys)}}, {"key": 1, "url": 1}).to_list(len(keys))
    values = {**DEFAULTS, **{keys[row["key"]]: row["url"] for row in rows}}
    return [Profile(platform=p, label=info[0], url=values.get(p)) for p, info in PLATFORMS.items()]


async def save_profile(platform: str, url: str | None) -> Profile:
    label, _, _ = platform_info(platform)
    key = setting_key(platform)
    update = {"$set": {"key": key, "url": url}}
    try:
        await db.settings.update_one({"_id": key}, update, upsert=True)
    except DuplicateKeyError:
        # Another administrator created this platform's setting concurrently.
        await db.settings.update_one({"_id": key}, update)
    return Profile(platform=platform, label=label, url=url)


@router.put("/{platform}", response_model=Profile)
async def set_profile(platform: str, body: ProfileURL, admin: dict = Depends(require_role("admin"))):
    return await save_profile(platform, profile_url(platform, body.url))


@router.delete("/{platform}", response_model=Profile)
async def remove_profile(platform: str, admin: dict = Depends(require_role("admin"))):
    # A saved empty value also hides any packaged default after a restart.
    return await save_profile(platform, None)
