"""Pre-scaffolded pytest fixtures for the FastAPI backend.

Tests hit the live uvicorn process managed by supervisor (not an in-process ASGI app), so
the app under test is the same one the frontend and Playwright see. Do NOT re-create this
file — add app-specific fixtures below the marker at the bottom.
"""

import os

import httpx
import pytest
import pytest_asyncio

BACKEND_URL = os.environ.get("BACKEND_URL", "http://localhost:8001")
API_URL = f"{BACKEND_URL}/api"


def api_url(path: str = "") -> str:
    """Absolute URL for an /api route: api_url("/status") -> http://localhost:8001/api/status."""
    return f"{API_URL}{path}"


@pytest.fixture(scope="session")
def backend_url() -> str:
    return BACKEND_URL


@pytest.fixture
def client():
    """Sync httpx client rooted at /api — the default for endpoint tests.

    Example:
        def test_status(client):
            assert client.get("/status").status_code == 200
    """
    with httpx.Client(base_url=API_URL, timeout=30.0) as c:
        yield c


@pytest_asyncio.fixture
async def aclient():
    """Async variant, for tests that also await motor/backend helpers directly."""
    async with httpx.AsyncClient(base_url=API_URL, timeout=30.0) as c:
        yield c


# --- app-specific fixtures below this line ---


# Every /api route except /api/clerk/config needs a signed-in Clerk session (added after these
# security checks were first written). Tests run as the admin test user: set SPENDLENS_TEST_TOKEN,
# or run `CLERK_TEST_PASSWORD=... python backend/tests/clerk_tokens.py` to write .clerk_tokens.json.
import json as _json
import pathlib as _pathlib


def _test_token() -> str:
    tok = os.environ.get("SPENDLENS_TEST_TOKEN", "")
    f = _pathlib.Path(__file__).with_name(".clerk_tokens.json")
    if not tok and f.exists():
        tok = _json.loads(f.read_text())["admin"]["token"]
    return tok


_TOKEN = _test_token()
if _TOKEN:
    for _cls in (httpx.Client, httpx.AsyncClient):
        _orig_init = _cls.__init__

        def _init(self, *a, _orig=_orig_init, **kw):
            kw["headers"] = {"Authorization": f"Bearer {_TOKEN}", **(kw.get("headers") or {})}
            _orig(self, *a, **kw)

        _cls.__init__ = _init
