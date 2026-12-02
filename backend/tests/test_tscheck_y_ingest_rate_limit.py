"""SEC-002: ingest endpoints are rate-limited (6 / 600s per IP) and concurrency-capped
(max 2 queued/running jobs at once), sharing one "ingest" bucket between
POST /api/datasets/sample and POST /api/datasets/upload.

IMPORTANT: run this file LAST in the backend session — it deliberately exhausts the
ingest rate bucket for this process's IP, which then blocks further uploads/samples for
up to 600s. test_tscheck_formula_injection_export.py (which also calls
POST /api/datasets/sample /upload once) is expected to run BEFORE this file so its single
call is accounted for below; this file's name sorts after it alphabetically.
"""

import time

import pytest

TS = int(time.time())


def _wait_idle(client, timeout=40):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        jobs = client.get("/jobs").json()
        if not any(j["status"] in ("queued", "running") for j in jobs):
            return
        time.sleep(1)


def _wait_done(client, job_id, timeout=40):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        j = client.get(f"/jobs/{job_id}").json()
        if j["status"] in ("done", "failed"):
            return j["status"]
        time.sleep(1)
    return "timeout"


@pytest.fixture(scope="module")
def cleanup_ids():
    ids: list[str] = []
    yield ids
    import httpx
    with httpx.Client(base_url="http://localhost:8001/api", timeout=30.0) as c:
        for ds_id in ids:
            c.delete(f"/datasets/{ds_id}")
        # restore Northwind as active
        items = c.get("/datasets").json()["items"]
        northwind = next((d for d in items if d["name"] == "Northwind Group (sample)" and d["status"] == "ready"), None)
        if northwind:
            c.post("/datasets/active", json={"dataset_id": northwind["id"]})


def test_ingest_concurrency_cap_rejects_third_job(client, cleanup_ids):
    _wait_idle(client, timeout=40)

    responses = []
    for i in range(3):
        r = client.post("/datasets/sample", json={"rows": 20000, "name": f"tscheck-conc-{TS}-{i}"})
        responses.append(r)

    codes = [r.status_code for r in responses]
    assert 429 in codes, f"expected a concurrency 429 among responses, got {codes}"
    rejected = next(r for r in responses if r.status_code == 429)
    assert "still processing" in rejected.json().get("detail", ""), rejected.text

    job_ids, ds_ids = [], []
    for r in responses:
        if r.status_code == 200:
            job_ids.append(r.json()["id"])
            ds_ids.append(r.json()["dataset_id"])
    cleanup_ids.extend(ds_ids)

    for jid in job_ids:
        status = _wait_done(client, jid)
        assert status == "done", f"job {jid} ended in {status}"


def test_ingest_rate_limit_returns_429_with_retry_after(client, cleanup_ids):
    _wait_idle(client, timeout=40)

    last_429 = None
    attempts = 0
    for i in range(8):
        attempts += 1
        r = client.post("/datasets/sample", json={"rows": 1000, "name": f"tscheck-rate-{TS}-{i}"})
        if r.status_code == 429:
            last_429 = r
            break
        assert r.status_code == 200, r.text
        ds_id = r.json()["dataset_id"]
        job_id = r.json()["id"]
        cleanup_ids.append(ds_id)
        status = _wait_done(client, job_id)
        assert status == "done", f"job {job_id} ended in {status}"

    assert last_429 is not None, "expected the ingest bucket to return 429 within 6 attempts"
    detail = last_429.json().get("detail", "")
    assert detail.startswith("Too many requests"), detail
    assert "retry-after" in {k.lower() for k in last_429.headers.keys()}, dict(last_429.headers)
