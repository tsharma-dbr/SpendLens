"""Local route checks. Run from backend with python -m unittest discover -s tests -p test_member_access.py.
Extra test dependency: mongomock-motor. No Clerk account or running MongoDB is needed.
"""
import asyncio
import os
import time
from tempfile import TemporaryDirectory
from pathlib import Path
import unittest
from importlib import import_module
from types import SimpleNamespace
from unittest.mock import Mock, patch

import jwt
import requests
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi import FastAPI
from fastapi.testclient import TestClient
from mongomock_motor import AsyncMongoMockClient

os.environ.setdefault("MONGO_URL", "mongodb://localhost:27017")
os.environ.setdefault("DB_NAME", "spendlens_test")
from lib import auth
from routers import mobile, social_profiles, users

clerk = import_module(auth.require_user.__module__)
key = rsa.generate_private_key(public_exponent=65537, key_size=2048)


class MemberAccess(unittest.TestCase):
    def setUp(self):
        self.db = AsyncMongoMockClient().spendlens
        def start(patcher):
            self.addCleanup(patcher.stop)
            return patcher.start()
        start(patch.object(auth, "db", self.db))
        start(patch.object(users, "db", self.db))
        start(patch.object(social_profiles, "db", self.db))
        start(patch.dict(os.environ, {"CLERK_SECRET_KEY": "local-test-only", "ADMIN_EMAIL": "owner@example.com"}))
        signing_keys = start(patch.object(clerk, "_jwks_client"))
        signing_keys.return_value.get_signing_key_from_jwt.return_value = SimpleNamespace(key=key.public_key())
        self.profiles = start(patch.object(requests, "get", side_effect=self.profile))
        self.send = start(patch.object(requests, "post", return_value=Mock(status_code=201)))
        app = FastAPI()
        app.include_router(users.router, prefix="/api")
        app.include_router(mobile.router, prefix="/api")
        app.include_router(social_profiles.router, prefix="/api")
        self.client = TestClient(app)
        self.addCleanup(self.client.close)

    @staticmethod
    def profile(url, **_):
        uid = url.rsplit("/", 1)[1]
        email = "owner@example.com" if uid in ("owner", "invited_owner", "unverified") else uid + "@example.com"
        result = Mock()
        result.json.return_value = {
            "primary_email_address_id": "primary",
            "email_addresses": [{"id": "primary", "email_address": email,
                                 "verification": {"status": "unverified" if uid == "unverified" else "verified"}}],
            "public_metadata": {"spendlens_onboarding": "member_invitation"} if uid.startswith("invited") else {},
        }
        return result

    @staticmethod
    def session(uid, expiry=300):
        token = jwt.encode({"sub": uid, "sid": "local_session", "exp": int(time.time()) + expiry}, key, algorithm="RS256")
        return {"Authorization": "Bearer " + token}

    def test_two_members_and_repeat_sign_in(self):
        for uid in ("analyst", "reviewer", "analyst"):
            result = self.client.get("/api/me", headers=self.session(uid))
            self.assertEqual(result.status_code, 200)
            self.assertEqual(result.json()["role"], "member")
        self.assertEqual(self.profiles.call_count, 2)
        people = self.client.get("/api/users", headers=self.session("owner")).json()["users"]
        self.assertEqual({p["user_id"] for p in people}, {"owner", "analyst", "reviewer"})

    def test_private_analysis(self):
        for headers in ({}, self.session("analyst", -60)):
            self.assertEqual(self.client.get("/api/mobile/workspace", headers=headers).status_code, 401)
        result = self.client.get("/api/mobile/workspace", headers=self.session("analyst"))
        self.assertEqual(result.status_code, 200)
        self.assertIn("no-store", result.headers["cache-control"])
        self.assertIn('id="sample"', result.json()["html"])

    def test_administrator_operations(self):
        for headers, status in (({}, 401), (self.session("analyst"), 403)):
            for method, path, data in (("GET", "/users", None), ("POST", "/users/invitations", {"email":"analyst@example.com"}),
                                       ("PATCH","/users/analyst/role", {"role":"admin"})):
                result = self.client.request(method, "/api"+path, headers=headers, json=data)
                self.assertEqual(result.status_code, status)
        self.send.assert_not_called()

    def test_submission_archive(self):
        self.assertEqual(self.client.get("/api/capstone/submission.zip").status_code, 401)
        with TemporaryDirectory() as tmp:
            path = Path(tmp) / "capstone.zip"
            with patch.dict(os.environ, {"SPENDLENS_SUBMISSION_ZIP": str(path)}):
                self.assertEqual(self.client.get("/api/capstone/submission.zip", headers=self.session("analyst")).status_code, 503)
                path.write_bytes(b"archive fixture")
                result = self.client.get("/api/capstone/submission.zip", headers=self.session("analyst"))
                self.assertEqual(result.status_code, 200)
                self.assertEqual(result.content, path.read_bytes())
                self.assertIn("no-store", result.headers["cache-control"])

    def test_member_invitations(self):
        headers = self.session("owner")
        for name in ("Analyst", "Reviewer"):
            result = self.client.post("/api/users/invitations", headers=headers, json={"email":name+"@example.com"})
            self.assertEqual(result.status_code, 201)
            self.assertEqual(result.json(), {"status":"invited", "role":"member"})
            sent = self.send.call_args.kwargs["json"]
            self.assertEqual(sent["email_address"], name.lower()+"@example.com")
            self.assertEqual(sent["public_metadata"], {"spendlens_onboarding":"member_invitation"})
        self.assertEqual(self.send.call_count, 2)

    def test_invitation_validation(self):
        for payload, status in (({"email":"owner@example.com"},409), ({"email":"invalid"},422),
                                ({"email":"reviewer@example.com","role":"admin"},422)):
            result = self.client.post("/api/users/invitations", headers=self.session("owner"), json=payload)
            self.assertEqual(result.status_code, status)
        self.send.assert_not_called()

    def test_invitation_errors(self):
        for code, expected in ((422,409),(429,429),(500,502)):
            self.send.return_value.status_code = code
            result = self.client.post("/api/users/invitations", headers=self.session("owner"), json={"email":"reviewer@example.com"})
            self.assertEqual(result.status_code, expected)
        self.send.side_effect = requests.Timeout()
        result = self.client.post("/api/users/invitations", headers=self.session("owner"), json={"email":"reviewer@example.com"})
        self.assertEqual(result.status_code, 503)

    def test_owner_bootstrap(self):
        for uid, role in (("unverified","member"), ("invited_owner","member"), ("owner","admin")):
            self.assertEqual(self.client.get("/api/me", headers=self.session(uid)).json()["role"], role)

    def test_profile_permissions(self):
        endpoint = "/api/social-profiles"
        self.assertEqual(self.client.get(endpoint).status_code, 401)
        for headers, expected in (({}, 401), (self.session("reviewer"), 403)):
            self.assertEqual(self.client.put(endpoint + "/github", headers=headers,
                             json={"url": "https://github.com/Example"}).status_code, expected)
            self.assertEqual(self.client.delete(endpoint + "/github", headers=headers).status_code, expected)
        rows = self.client.get(endpoint, headers=self.session("reviewer")).json()
        self.assertEqual({r["platform"]: r["url"] for r in rows if r["url"]}, social_profiles.DEFAULTS)

    def test_profile_edits_persist_and_removal_hides_a_default(self):
        endpoint = "/api/social-profiles"
        owner, reader = self.session("owner"), self.session("reviewer")
        saved = self.client.put(endpoint + "/linkedin", headers=owner,
                                json={"url": "https://www.linkedin.com/in/analyst/?trk=share"})
        self.assertEqual(saved.status_code, 200)
        self.assertEqual(saved.json()["url"], "https://linkedin.com/in/analyst")
        for _ in range(2):
            self.assertEqual(self.client.delete(endpoint + "/github", headers=owner).status_code, 200)
        rows = self.client.get(endpoint, headers=reader).json()
        urls = {r["platform"]: r["url"] for r in rows}
        self.assertEqual(urls["linkedin"], saved.json()["url"])
        self.assertIsNone(urls["github"])
        with patch.object(social_profiles, "ENV", "other-environment"):
            rows = self.client.get(endpoint, headers=reader).json()
            self.assertEqual({r["platform"]: r["url"] for r in rows if r["url"]}, social_profiles.DEFAULTS)
        self.assertEqual(self.client.put(endpoint + "/github", headers=owner,
                         json={"url": "https://github.com/Example"}).json()["url"], "https://github.com/Example")

    def test_profile_address_formats(self):
        examples = {
            "github": "github.com/Example", "linkedin": "linkedin.com/company/example",
            "instagram": "instagram.com/example", "facebook": "facebook.com/profile.php?id=12345",
            "x": "x.com/example", "youtube": "youtube.com/@example", "discord": "discord.com/users/123456789012345678",
            "slack": "example.slack.com/",
        }
        for platform, address in examples.items():
            with self.subTest(platform=platform):
                value = "https://" + address
                res = self.client.put("/api/social-profiles/" + platform, headers=self.session("owner"), json={"url": value})
                self.assertEqual(res.status_code, 200)
                self.assertEqual(res.json()["url"], value)
        for platform, value in (("discord", "https://discord.gg/Example"),
                                ("slack", "https://app.slack.com/client/T0123/C0456")):
            res = self.client.put("/api/social-profiles/" + platform, headers=self.session("owner"), json={"url": value})
            self.assertEqual(res.status_code, 200)
            self.assertEqual(res.json()["url"], value)

    def test_invalid_profile_leaves_previous_value_intact(self):
        endpoint = "/api/social-profiles/instagram"
        owner = self.session("owner")
        self.client.put(endpoint, headers=owner, json={"url": "https://instagram.com/example"})
        for url in ("http://instagram.com/example", "https://example.org/example",
                    "https://instagram.com/", "https://name@instagram.com/example"):
            self.assertEqual(self.client.put(endpoint, headers=owner, json={"url": url}).status_code, 422)
        self.assertEqual(self.client.put("/api/social-profiles/unlisted", headers=owner,
                         json={"url": "https://example.org/example"}).status_code, 404)
        rows = self.client.get("/api/social-profiles", headers=self.session("reviewer")).json()
        self.assertEqual(next(r["url"] for r in rows if r["platform"] == "instagram"), "https://instagram.com/example")

    def test_environment_isolation(self):
        other = "live" if auth.ENV == "preview" else "preview"
        asyncio.run(self.db.users.insert_one({"env":other, "user_id":"analyst", "role":"admin"}))
        self.assertEqual(self.client.get("/api/me", headers=self.session("analyst")).json()["role"], "member")
        self.assertEqual(self.client.patch("/api/users/analyst/role", headers=self.session("owner"), json={"role":"member"}).status_code, 200)
        self.assertEqual(asyncio.run(self.db.users.find_one({"env":other}))["role"], "admin")

    def test_legacy_member_migration(self):
        asyncio.run(self.db.users.insert_one({"user_id":"analyst", "role":"admin", "created_at":"2025-02-02"}))
        result = self.client.get("/api/me", headers=self.session("analyst")).json()
        self.assertEqual(result["role"], "member")
        self.assertEqual(result["created_at"], "2025-02-02")
        self.assertEqual(asyncio.run(self.db.users.count_documents({"user_id":"analyst"})), 1)
