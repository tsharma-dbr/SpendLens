import asyncio
from contextlib import asynccontextmanager, suppress
from fastapi import FastAPI, APIRouter, Depends
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
import os
import logging
from pathlib import Path


ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# MongoDB connection
from lib.db import client, ensure_indexes  # noqa: E402
from routers import advisor, analytics, billing, datasets, exports, mobile, social_profiles, users  # noqa: E402
from lib.auth import current_member, move_retired_roles  # noqa: E402

try:  # launched as `backend.server`
    from backend.clerk_auth import clerk_router
except ModuleNotFoundError:  # launched from inside backend/ as `server`
    from clerk_auth import clerk_router

logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(name)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)


async def _startup():
    await ensure_indexes()
    await move_retired_roles()
    try:
        await datasets.ensure_seed()
    except Exception:
        logger.exception("seeding failed")


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.index_task = asyncio.create_task(_startup())  # background: never block boot
    yield
    app.state.index_task.cancel()
    with suppress(asyncio.CancelledError):
        await app.state.index_task
    client.close()


app = FastAPI(lifespan=lifespan, title="SpendLens API")
api_router = APIRouter(prefix="/api")


@api_router.get("/")
async def root():
    return {"message": "SpendLens API", "status": "ok"}


# Every workspace route needs a signed-in person; admin-only routes add require_role("admin").
signed_in = [Depends(current_member)]
api_router.include_router(datasets.router, dependencies=signed_in)
api_router.include_router(analytics.router, dependencies=signed_in)
api_router.include_router(advisor.router, dependencies=signed_in)
api_router.include_router(exports.router, dependencies=signed_in)
api_router.include_router(users.router)
api_router.include_router(mobile.router)
api_router.include_router(social_profiles.router)
api_router.include_router(billing.router, dependencies=signed_in)
api_router.include_router(billing.webhook_router)  # Razorpay signs these; no user session

app.add_middleware(
    CORSMiddleware,
    allow_credentials=False,
    allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(clerk_router)  # /api/clerk/config and /api/__clerk/*
# Include the router in the main app — keep this the last statement
app.include_router(api_router)
