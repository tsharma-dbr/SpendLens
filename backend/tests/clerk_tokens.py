"""Test helper: ensures the admin + member Clerk test users exist (preview dev instance only) and writes
fresh session tokens + one-time sign-in tickets to /app/backend/tests/.clerk_tokens.json (git-ignored scratch).
Run: CLERK_TEST_PASSWORD=<choose one> python backend/tests/clerk_tokens.py"""

import json
import os
import urllib.parse
import urllib.request

from dotenv import load_dotenv
from pymongo import MongoClient

load_dotenv("/app/backend/.env")
SK = os.environ["CLERK_SECRET_KEY"]
OUT = "/app/backend/tests/.clerk_tokens.json"


def bapi(path, body=None, method="POST"):
    req = urllib.request.Request("https://api.clerk.com/v1" + path, method=method,
                                 data=json.dumps(body).encode() if body is not None else None,
                                 headers={"Authorization": "Bearer " + SK, "Content-Type": "application/json",
                                          "User-Agent": "emergent-test"})
    return json.load(urllib.request.urlopen(req))


db = MongoClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]
out = {}
for role in ["admin", "member"]:
    email = f"spendlens.{role}+clerk_test@example.com"
    found = bapi(f"/users?email_address={urllib.parse.quote(email)}", method="GET")
    u = found[0] if found else bapi("/users", {"email_address": [email], "password": os.environ["CLERK_TEST_PASSWORD"],
                                               "skip_password_checks": True, "first_name": role.title(),
                                               "last_name": "Tester"})
    s = bapi("/sessions", {"user_id": u["id"]})
    out[role] = {"id": u["id"], "email": email,
                 "token": bapi(f"/sessions/{s['id']}/tokens", {"expires_in_seconds": 3600})["jwt"],
                 "ticket": bapi("/sign_in_tokens", {"user_id": u["id"], "expires_in_seconds": 3600})["token"]}
    db.users.update_one({"user_id": u["id"]}, {"$set": {"role": role, "env": "preview", "email": email,
                                                         "name": f"{role.title()} Tester"}}, upsert=True)
json.dump(out, open(OUT, "w"))
print({k: v["id"] for k, v in out.items()})
