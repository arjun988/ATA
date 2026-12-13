"""Deliberate, local-only matter uploads for Review Desk. No legacy AI ingestion."""
import asyncio
import hashlib
import json
import os
import signal
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

from fastapi import HTTPException
from starlette.concurrency import run_in_threadpool

from app.core.config import get_settings
from app.models.case import Case
from app.models.research import UploadedDocument
from app.models.user import User
from app.services import review_desk as review
from app.services.crypto_at_rest import encrypt_bytes, encrypt_text

SLOTS = asyncio.Semaphore(2)
TYPES = {".pdf": "application/pdf", ".txt": "text/plain", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg"}


def readiness():
    languages = []
    if shutil.which("tesseract"):
        try:
            result = subprocess.run(["tesseract", "--list-langs"], capture_output=True, text=True, timeout=5, check=True)
            languages = [s for s in result.stdout.splitlines() if s in ("eng", "hin", "mar")]
        except (OSError, subprocess.SubprocessError):
            pass
    return {"pdf_text_available": True, "ocr_available": bool(languages) and bool(shutil.which("pdftoppm")),
        "ocr_languages": languages, "max_bytes": 10 * 1024 * 1024, "max_pages": 50, "max_ocr_pages": 10}


def prepare(data, suffix, mode, language):
    with tempfile.TemporaryDirectory(prefix="ata-review-") as folder:
        path = Path(folder) / ("input" + suffix)
        output = Path(folder) / "result.json"
        path.write_bytes(data)
        try:
            worker = subprocess.Popen([sys.executable, "-m", "app.services.review_extract_worker", str(path), suffix[1:], mode, language, str(output)],
                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True,
                env={**os.environ, "OMP_THREAD_LIMIT": "1", "OMP_NUM_THREADS": "1"})
            try:
                worker.wait(timeout=120)
            except subprocess.TimeoutExpired:
                # Kill the worker group, including an active renderer/OCR child, before removing temporary files.
                try:
                    os.killpg(worker.pid, signal.SIGKILL)
                except ProcessLookupError:
                    pass
                worker.wait()
                raise
            if not output.exists() or output.stat().st_size > 2_000_000:
                raise HTTPException(422, "Local extraction failed or exceeded its resource limits")
            result = json.loads(output.read_text(encoding="utf-8"))
        except subprocess.TimeoutExpired as exc:
            raise HTTPException(422, "Local extraction timed out; use a smaller document") from exc
        if "error" in result:
            raise HTTPException(422, result["error"])
        if not result["extracted_text"].strip():
            raise HTTPException(422, "No readable text was extracted. Try local OCR or a clearer copy.")
        if len(result["extracted_text"]) > review.MAX_SOURCE_CHARS:
            raise HTTPException(422, "Extracted text exceeds the review limit")
        return result


async def upload(db, actor, case_id, upload_id, file, mode, language, acknowledged):
    if not acknowledged:
        raise HTTPException(422, "Acknowledge that this upload is added to the matter and visible to its authorized members")
    if mode not in ("none", "missing", "all") or language not in ("eng", "eng+hin", "eng+mar", "eng+hin+mar"):
        raise HTTPException(422, "Unsupported OCR selection")
    await review.matter_access(db, actor, case_id, write=True)
    name = (file.filename or "upload").replace("\\", "/").split("/")[-1][:200]
    suffix = Path(name).suffix.lower()
    if suffix not in TYPES:
        raise HTTPException(422, "Use PDF, PNG, JPEG or UTF-8 text")
    data = await file.read(10 * 1024 * 1024 + 1)
    if not data or len(data) > 10 * 1024 * 1024:
        raise HTTPException(422, "Upload a nonempty file of at most 10 MB")
    signatures = {".pdf": b"%PDF-", ".png": b"\x89PNG\r\n\x1a\n", ".jpg": b"\xff\xd8", ".jpeg": b"\xff\xd8"}
    if suffix in signatures and not data.startswith(signatures[suffix]):
        raise HTTPException(422, "File contents do not match the selected PDF/image format")
    fp = review.digest({"sha256": hashlib.sha256(data).hexdigest(), "name": name, "ocr": mode, "language": language})
    actor_id = actor.id

    async def existing():
        prior = await db.get(UploadedDocument, upload_id)
        if prior:
            meta = prior.analysis or {}
            if prior.case_id != case_id or meta.get("review_upload_actor") != str(actor_id) or meta.get("review_upload_fingerprint") != fp:
                review.conflict()
            return {"id": prior.id, "filename": prior.filename, "notice": "Matter upload saved. Preview it before retaining a review copy."}
        return None

    prior = await existing()
    if prior:
        return prior
    await db.commit()  # Never retain membership/matter locks during extraction.
    try:
        await asyncio.wait_for(SLOTS.acquire(), timeout=1)
    except TimeoutError as exc:
        raise HTTPException(429, "Local document preparation is busy; retry shortly") from exc
    try:
        status = await run_in_threadpool(readiness)
        if mode != "none" and (not status["ocr_available"] or not set(language.split("+")).issubset(status["ocr_languages"])):
            raise HTTPException(503, "Selected local OCR languages are not installed")
        prepared = await run_in_threadpool(prepare, data, suffix, mode, language)
    finally:
        SLOTS.release()
    db.expire_all()
    actor = await db.get(User, actor_id)
    if actor is None:
        raise HTTPException(401, "User inactive or missing")
    await review.matter_access(db, actor, case_id, write=True)
    prior = await existing()
    if prior:
        return prior
    case = await db.get(Case, case_id)
    root = Path(get_settings().upload_dir) / str(case.user_id) / str(case.id)
    root.mkdir(parents=True, exist_ok=True)
    path = root / (str(upload_id) + suffix)
    try:
        with path.open("xb") as stream:
            stream.write(encrypt_bytes(data))
    except FileExistsError as exc:
        raise HTTPException(409, "Upload identifier already has a stored file; use a new identifier") from exc
    try:
        doc = UploadedDocument(id=upload_id, user_id=case.user_id, case_id=case_id, version=1,
            filename=name, content_type=TYPES[suffix], storage_path=str(path), doc_kind="evidence",
            extracted_text=encrypt_text(prepared["extracted_text"]), analysis={"review_preparation": review.encode(prepared),
                "review_upload_actor": str(actor_id), "review_upload_fingerprint": fp})
        db.add(doc)
        review.audit(db, actor, "local_upload_prepared", upload_id)
        await db.commit()
    except Exception:
        await db.rollback()
        # Keep the encrypted file on ambiguous commit failures for recovery; never delete a possibly committed original.
        raise
    return {"id": doc.id, "filename": doc.filename, "notice": "Matter upload saved. Preview it before retaining a review copy."}
