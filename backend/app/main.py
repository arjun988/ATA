from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api import court_tracking, client_updates, time_history, time_entries, tasks, diary_debriefs, diary_drafts, diary, organizations, auth, cases, conversations, intelligence, learning, legal, matter, meta, research, speech, voice, workspace, ws
from app.core.config import get_settings
from app.core.logging import configure_logging, get_logger
from app.core.redis import close_redis
from app.api import vault
from app.api import drafting_studio
from app.api import review_desk
from app.api import hearing_prep

settings = get_settings()
configure_logging(settings.environment)
logger = get_logger("main")


@asynccontextmanager
async def lifespan(app: FastAPI):
    Path(settings.upload_dir).mkdir(parents=True, exist_ok=True)
    logger.info("startup", app=settings.app_name, env=settings.environment)
    yield
    await close_redis()
    logger.info("shutdown")


app = FastAPI(
    title="A.T.A. API",
    description="Awaaz. Tathya. Adhikar. — multilingual legal intelligence API",
    version="0.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list or ["http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(meta.router)
app.include_router(auth.router, prefix="/api")
app.include_router(organizations.router, prefix="/api")
app.include_router(vault.router, prefix="/api")
app.include_router(drafting_studio.router, prefix="/api")
app.include_router(review_desk.router, prefix="/api")
app.include_router(hearing_prep.router, prefix="/api")
app.include_router(conversations.router, prefix="/api")
app.include_router(legal.router, prefix="/api")
app.include_router(learning.router, prefix="/api")
app.include_router(research.router, prefix="/api")
app.include_router(cases.router, prefix="/api")
app.include_router(diary.router, prefix="/api")
app.include_router(diary_drafts.router, prefix="/api")
app.include_router(diary_debriefs.router, prefix="/api")
app.include_router(tasks.router, prefix="/api")
app.include_router(time_entries.router, prefix="/api")
app.include_router(time_history.router, prefix="/api")
app.include_router(client_updates.router, prefix="/api")
app.include_router(court_tracking.router, prefix="/api")
app.include_router(matter.router, prefix="/api")
app.include_router(intelligence.router, prefix="/api")
app.include_router(workspace.router, prefix="/api")
app.include_router(voice.router, prefix="/api")
app.include_router(speech.router, prefix="/api")
app.include_router(ws.router)


@app.exception_handler(Exception)
async def unhandled(request: Request, exc: Exception):
    logger.error("unhandled_error", path=str(request.url.path), error=str(exc))
    return JSONResponse(status_code=500, content={"detail": "Internal server error", "code": "internal"})
