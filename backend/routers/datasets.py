"""Datasets, uploads and background ingestion jobs."""

import logging
import tempfile
from pathlib import Path

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile

from lib.db import db
from lib.ingest import run_ingest
from lib.auth import require_role
from lib.safety import rate_limit
from lib.workspace import audit, get_active_dataset_id, new_id, now_iso, set_active_dataset, spawn
from models.schemas import ActiveRequest, Dataset, DatasetList, Job, SampleRequest

router = APIRouter()
logger = logging.getLogger(__name__)
MAX_BYTES = 200 * 1024 * 1024
ALLOWED = {".csv", ".txt", ".xlsx", ".xls"}
MAX_CONCURRENT_JOBS = 2


async def _start(name: str, source: str, filename: str | None, *, path: str | None = None,
                 sample_rows: int | None = None) -> Job:
    if await db.jobs.count_documents({"status": {"$in": ["queued", "running"]}}) >= MAX_CONCURRENT_JOBS:
        if path:
            Path(path).unlink(missing_ok=True)
        raise HTTPException(429, "Another import is still processing — please wait for it to finish.")
    ds_id, job_id = new_id(), new_id()
    await db.datasets.insert_one({"id": ds_id, "name": name, "source": source, "filename": filename,
                                  "status": "processing", "row_count": 0, "total_spend": 0, "total_co2e_kg": 0,
                                  "created_at": now_iso()})
    job = Job(id=job_id, kind=source, status="queued", stage="Queued", dataset_id=ds_id)
    await db.jobs.insert_one({**job.model_dump(), "created_at": now_iso()})
    spawn(run_ingest(job_id, ds_id, path=path, sample_rows=sample_rows))
    return job


async def ensure_seed() -> None:
    """Startup: recover interrupted jobs and seed the Northwind sample on an empty workspace."""
    stuck = await db.datasets.find({"status": "processing"}, {"id": 1}).to_list(100)
    for s in stuck:  # ingestion was interrupted by a restart: remove its partial rows only
        await db.transactions.delete_many({"dataset_id": s["id"]})
        await db.datasets.update_one({"id": s["id"]}, {"$set": {"status": "failed", "error": "Interrupted by restart"}})
        await db.jobs.update_many({"dataset_id": s["id"], "status": {"$in": ["queued", "running"]}},
                                  {"$set": {"status": "failed", "stage": "Failed", "message": "Interrupted by restart"}})
    if not await db.datasets.count_documents({"status": "ready"}):
        logger.info("Seeding Northwind Group sample dataset")
        await _start("Northwind Group (sample)", "sample", None, sample_rows=50_000)


@router.get("/datasets", response_model=DatasetList)
async def list_datasets():
    docs = await db.datasets.find({"status": {"$ne": "deleted"}}, {"_id": 0}).sort("created_at", -1).to_list(200)
    return DatasetList(items=[Dataset(**d) for d in docs], active_id=await get_active_dataset_id())


@router.post("/datasets/active", response_model=DatasetList)
async def activate(req: ActiveRequest):
    ds = await db.datasets.find_one({"id": req.dataset_id, "status": "ready"})
    if not ds:
        raise HTTPException(404, "Dataset not found or still processing")
    await set_active_dataset(req.dataset_id)
    await audit("activate", "dataset", req.dataset_id, "User", f"Switched to dataset '{ds['name']}'")
    return await list_datasets()


@router.post("/datasets/sample", response_model=Job, dependencies=[Depends(rate_limit("ingest", 6, 600))])
async def generate_sample(req: SampleRequest):
    name = req.name or f"Northwind Group — {req.rows:,} rows"
    return await _start(name, "sample", None, sample_rows=req.rows)


@router.post("/datasets/upload", response_model=Job, dependencies=[Depends(rate_limit("ingest", 6, 600))])
async def upload(file: UploadFile = File(...)):
    suffix = Path(file.filename or "").suffix.lower()
    if suffix not in ALLOWED:
        raise HTTPException(400, "Unsupported file type. Upload a .csv, .xlsx or .xls file.")
    tmp = tempfile.NamedTemporaryFile(delete=False, suffix=suffix, dir="/tmp")
    size = 0
    try:
        while chunk := await file.read(1024 * 1024):
            size += len(chunk)
            if size > MAX_BYTES:
                raise HTTPException(413, "File is larger than 200 MB.")
            tmp.write(chunk)
    except HTTPException:
        tmp.close()
        Path(tmp.name).unlink(missing_ok=True)
        raise
    tmp.close()
    if size == 0:
        Path(tmp.name).unlink(missing_ok=True)
        raise HTTPException(400, "The file is empty.")
    stem = Path(file.filename or "upload").stem[:60]
    return await _start(stem, "upload", file.filename, path=tmp.name)


@router.get("/jobs/{job_id}", response_model=Job)
async def get_job(job_id: str):
    doc = await db.jobs.find_one({"id": job_id}, {"_id": 0})
    if not doc:
        raise HTTPException(404, "Job not found")
    return Job(**doc)


@router.get("/jobs", response_model=list[Job])
async def recent_jobs():
    docs = await db.jobs.find({}, {"_id": 0}).sort("created_at", -1).to_list(10)
    return [Job(**d) for d in docs]


@router.delete("/datasets/{dataset_id}", response_model=DatasetList, dependencies=[Depends(require_role("admin"))])
async def delete_dataset(dataset_id: str):
    ds = await db.datasets.find_one({"id": dataset_id})
    if not ds or ds["status"] == "deleted":
        raise HTTPException(404, "Dataset not found")
    if ds["status"] == "processing":
        raise HTTPException(409, "Dataset is still processing")
    # explicit user action: archive the dataset record, remove only its own rows
    await db.transactions.delete_many({"dataset_id": dataset_id})
    await db.anomalies.update_many({"dataset_id": dataset_id}, {"$set": {"status": "archived"}})
    await db.datasets.update_one({"id": dataset_id}, {"$set": {"status": "deleted", "deleted_at": now_iso()}})
    await audit("delete", "dataset", dataset_id, "User", f"Deleted dataset '{ds['name']}'")
    return await list_datasets()
