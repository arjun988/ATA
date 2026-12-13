"""Local evidence and separately enabled, explicitly consented generation jobs."""
import asyncio
import logging
import signal

from app.database.session import AsyncSessionLocal, engine
from app.services.review_jobs import process_one
from app.services.review_generation_jobs import process_next

log = logging.getLogger("review_worker")


async def main():
    stop = asyncio.Event()
    loop = asyncio.get_running_loop()
    for sig in (signal.SIGTERM, signal.SIGINT):
        loop.add_signal_handler(sig, stop.set)
    log.info("Review Desk worker started; generation requires explicit enablement and run consent")
    try:
        while not stop.is_set():
            delay = 2
            try:
                async with AsyncSessionLocal() as db, db.begin():
                    processed = await process_one(db)
                generated = await process_next(AsyncSessionLocal)
                delay = 0.1 if processed or generated else 2
            except Exception:
                # Never log document text, encrypted payloads, SQL params or credentials.
                log.error("Evidence worker transaction rolled back; retrying in 10 seconds")
                delay = 10
            try:
                await asyncio.wait_for(stop.wait(), timeout=delay)
            except asyncio.TimeoutError:
                pass
    finally:
        await engine.dispose()


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    asyncio.run(main())
