"""SEC-001: CSV and XLSX exports neutralise formula-injection text.

Uploads a small CSV where a vendor is '@cmd' and a description is '=1+1', waits for the
ingest job to finish, makes that dataset active, then checks that:
  - /api/exports/dataset.csv has those cells prefixed with a single quote
  - /api/exports/workbook.xlsx (sheet "Top vendors") has the risky vendor cell stored as
    text (data_type 's'), not a formula ('f'), and prefixed with a single quote.
Normal text ("Normal Vendor") must be left unchanged.

This test also restores the Northwind sample as the active dataset afterwards and deletes
the dataset it created, per cleanup policy. It consumes 1 call of the shared "ingest" rate
bucket (6 calls / 600s) — run this test file before test_tscheck_ingest_rate_limit.py in
the same session so the rate-limit test's accounting stays simple.
"""

import csv
import io
import time

import httpx
import openpyxl
import pytest

BACKEND_API = "http://localhost:8001/api"
UNIQUE = f"tscheck-injection-{int(time.time())}"
CSV_BODY = (
    "date,vendor,amount,description\n"
    f"2026-01-05,@cmd,123.45,-2+3\n"
    f"2026-01-06,Normal Vendor {UNIQUE},67.89,Normal text here\n"
    f"2026-01-07,=SUM(A1:A2),42.00,=1+1\n"
)


@pytest.fixture(scope="module")
def injection_dataset():
    client = httpx.Client(base_url=BACKEND_API, timeout=30.0)
    files = {"file": (f"{UNIQUE}.csv", CSV_BODY, "text/csv")}
    r = client.post("/datasets/upload", files=files)
    assert r.status_code == 200, r.text
    job = r.json()
    job_id = job["id"]
    ds_id = job["dataset_id"]

    deadline = time.monotonic() + 60
    status = None
    while time.monotonic() < deadline:
        jr = client.get(f"/jobs/{job_id}")
        assert jr.status_code == 200, jr.text
        status = jr.json()["status"]
        if status in ("done", "failed"):
            break
        time.sleep(1)
    assert status == "done", f"job did not complete: {status}"

    ar = client.post("/datasets/active", json={"dataset_id": ds_id})
    assert ar.status_code == 200, ar.text

    yield client, ds_id

    # cleanup: restore Northwind sample as active, delete the test dataset
    dl = client.get("/datasets")
    items = dl.json()["items"]
    northwind = next((d for d in items if d["name"] == "Northwind Group (sample)" and d["status"] == "ready"), None)
    if northwind:
        client.post("/datasets/active", json={"dataset_id": northwind["id"]})
    client.delete(f"/datasets/{ds_id}")
    client.close()


def test_csv_export_neutralises_formula_injection(injection_dataset):
    client, ds_id = injection_dataset
    r = client.get("/exports/dataset.csv")
    assert r.status_code == 200, r.text
    rows = list(csv.reader(io.StringIO(r.text)))
    header = rows[0]
    vendor_i, desc_i = header.index("vendor"), header.index("description")

    vendors = [row[vendor_i] for row in rows[1:]]
    descs = [row[desc_i] for row in rows[1:]]

    assert "'@cmd" in vendors, vendors
    assert "'=SUM(A1:A2)" in vendors, vendors
    assert "'-2+3" in descs, descs
    assert "'=1+1" in descs, descs
    assert f"Normal Vendor {UNIQUE}" in vendors, vendors
    assert "Normal text here" in descs, descs


def test_xlsx_export_neutralises_formula_injection(injection_dataset):
    client, ds_id = injection_dataset
    r = client.get("/exports/workbook.xlsx")
    assert r.status_code == 200, r.text
    wb = openpyxl.load_workbook(io.BytesIO(r.content))
    assert "Top vendors" in wb.sheetnames, wb.sheetnames
    ws = wb["Top vendors"]

    found_risky = False
    for row in ws.iter_rows(min_row=2):
        for cell in row:
            if isinstance(cell.value, str) and cell.value in ("'@cmd", "'=SUM(A1:A2)"):
                found_risky = True
                assert cell.data_type == "s", f"risky cell {cell.value!r} has data_type {cell.data_type!r}"
    assert found_risky, "expected a neutralised risky vendor cell in Top vendors sheet"
