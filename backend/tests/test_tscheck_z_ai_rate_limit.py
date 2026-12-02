"""SEC-002: AI endpoints (explain / advisor chat / recommendation draft) share one "ai"
rate-limit bucket of 15 calls / 60s per IP.

IMPORTANT: run this file LAST — it deliberately exhausts the "ai" bucket for this
process's IP, which then returns 429 for /api/anomalies/*/explain, /api/advisor/chat and
/api/recommendations/draft for up to 60s afterwards.
"""

import time


def _get_anomaly_id(client) -> str:
    r = client.get("/anomalies")
    r.raise_for_status()
    items = r.json()
    assert items, "expected at least one open anomaly on the active dataset"
    return items[0]["id"]


def test_ai_bucket_rate_limits_after_15_calls_and_is_shared(client):
    anomaly_id = _get_anomaly_id(client)

    # warm the cache so repeat calls are fast (no LLM round trip) and deterministic
    warm = client.post(f"/anomalies/{anomaly_id}/explain")
    assert warm.status_code in (200, 429), warm.text

    success = 0
    too_many = None
    # up to 16 calls: first 15 (minus whatever "warm" already consumed) should be 200,
    # the next one should 429. We just drive calls until we observe the 429.
    for _ in range(20):
        r = client.post(f"/anomalies/{anomaly_id}/explain")
        if r.status_code == 429:
            too_many = r
            break
        assert r.status_code == 200, r.text
        success += 1

    assert too_many is not None, f"expected a 429 after exhausting the ai bucket, got {success} successes without one"
    detail = too_many.json().get("detail", "")
    assert detail.startswith("Too many requests"), detail
    assert "retry-after" in {k.lower() for k in too_many.headers.keys()}, dict(too_many.headers)
    assert success <= 15, f"bucket should allow at most 15 calls before 429, got {success} successes"

    # bucket is shared across ai routes: advisor/chat and recommendations/draft should
    # also be 429 right now, without consuming a fresh quota window.
    chat_r = client.post("/advisor/chat", json={"message": "tscheck ping"})
    assert chat_r.status_code == 429, chat_r.text
    assert chat_r.json().get("detail", "").startswith("Too many requests")

    draft_r = client.post("/recommendations/draft", json={"anomaly_id": anomaly_id})
    assert draft_r.status_code == 429, draft_r.text
    assert draft_r.json().get("detail", "").startswith("Too many requests")
