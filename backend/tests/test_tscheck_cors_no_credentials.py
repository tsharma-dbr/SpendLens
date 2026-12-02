"""SEC: CORS no longer allows credentials.

GET /api/datasets with an Origin header from an untrusted origin must not come back
with Access-Control-Allow-Credentials: true.
"""


def test_cors_no_allow_credentials_header(client):
    resp = client.get("/datasets", headers={"Origin": "https://evil.example"})
    assert resp.status_code == 200, resp.text
    acac = resp.headers.get("access-control-allow-credentials")
    assert acac != "true", f"expected no allow-credentials header, got: {acac!r}"
