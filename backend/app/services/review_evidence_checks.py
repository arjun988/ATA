"""Bounded deterministic review candidates, not semantic or legal findings."""
from collections import defaultdict
from datetime import date
import re

from app.services import review_desk as review, review_evidence as evidence

DATE_PATTERN = re.compile(r"(?<!\w)(?:[0-9]{4}-[0-9]{2}-[0-9]{2}|[0-9]{1,2}[/.][0-9]{1,2}[/.][0-9]{4}|[0-9]{1,2}\s+(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+[0-9]{4})(?!\w)", re.IGNORECASE)


def content(kind, title, detail, **extra):
    return {"kind": kind, "status": "candidate", "title": title[:200], "detail": detail[:3000],
        "topic": "", "date_text": "", "event_date": None, "date_precision": "unknown", "notes": "", **extra}


def citations(entry):
    return [{k: c[k] for k in ("source_id", "start", "end", "quote")} for c in entry["citations"]]


def link(entry):
    value = entry["content"]
    return {"entry_id": str(entry["id"]), "revision": entry["version"], "title": value["title"],
        "kind": value["kind"], "status": value["status"], "detail": value["detail"]}


async def collect(db, row, source_ids, entries):
    saved = review.decode((await review.revision(db, row, row.version)).payload)
    if any(str(s) not in saved["source_ids"] for s in source_ids):
        review.missing()
    prior = {e["origin"].get("candidate", {}).get("key") for e in entries}
    items, limited = [], False

    def add(kind, value, quotes=None, links=None, source_ids=None):
        nonlocal limited
        candidate = {"check": kind, "content": value, "citations": quotes or [], "links": links or [], "source_ids": source_ids or []}
        # Display wording comes from the pinned revisions. Keep identity independent of presentation.
        candidate["key"] = review.digest({**candidate, "links": [
            {"entry_id": ref["entry_id"], "revision": ref["revision"]} for ref in candidate["links"]]})
        if candidate["key"] in prior:
            return
        prior.add(candidate["key"])
        if len(items) >= 100:
            limited = True
        else:
            items.append(candidate)

    # Board checks remain deterministic and explicit: different wording is not proof of contradiction.
    groups = defaultdict(list)
    for entry in entries:
        value = entry["content"]
        if value["status"] != "confirmed":
            continue
        if value["kind"] == "statement" and value["topic"]:
            groups[" ".join(value["topic"].casefold().split())].append(entry)
        if value["kind"] == "event" and value["date_precision"] != "exact":
            add("uncertain_event_date", content("gap", "Clarify event date: " + value["title"],
                "This confirmed event has an unknown or approximate date. Review source wording and resolve the date if possible.", topic=value["topic"]), citations(entry), [link(entry)])
    for group in groups.values():
        left = group[0]
        wording = " ".join(left["content"]["detail"].casefold().split())
        left_quotes = citations(left)
        for right in group[1:]:
            if " ".join(right["content"]["detail"].casefold().split()) == wording:
                continue
            right_quotes = citations(right)
            quotes = next(([a, b] for a in left_quotes for b in right_quotes if a != b), None)
            if quotes:
                add("different_statement_wording", content("discrepancy", "Compare statements: " + left["content"]["topic"],
                    "These statements share a topic but differ in wording. Compare their context, dates and scope before deciding whether they conflict.", topic=left["content"]["topic"]), quotes, [link(left), link(right)])
                break
    for source_id in source_ids:
        snapshot = await evidence.source_for(db, row, source_id)
        text = snapshot["extracted_text"]
        gaps = (snapshot.get("extraction") or {}).get("needs_review_pages", [])
        if gaps:
            add("extraction_gap", content("gap", "Check extraction: " + snapshot["filename"],
                "Retained extraction marks these physical pages for review: " + ", ".join(map(str, gaps)) +
                ". Compare the original page images to see what the extraction missed."), source_ids=[str(source_id)])
        count = 0
        for match in DATE_PATTERN.finditer(text):
            if count == 20:
                limited = True
                break
            count += 1
            raw = match.group()
            normalized = None
            if re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", raw):
                try:
                    normalized = date.fromisoformat(raw).isoformat()
                except ValueError:
                    pass
            start, end = max(0, match.start() - 120), min(len(text), match.end() + 180)
            add("date_mention", content("event", "Date mention: " + raw,
                "Describe what happened after inspecting this excerpt. A date mention alone does not identify an event.",
                date_text=raw, event_date=normalized, date_precision="exact" if normalized else "unknown"),
                [{"source_id": str(source_id), "start": start, "end": end, "quote": text[start:end]}])
    return {"items": items, "limited": limited, "version": row.version,
        "source_ids": [str(s) for s in source_ids],
        "notice": "Local candidates only: selected source date patterns/extraction gaps and confirmed register entries. Different wording is not proof of contradiction. Dates outside supported patterns and unselected documents are not examined. No provider call or automatic record save occurs."}


async def scan(db, actor, case_id, review_id, body):
    row = await review.session(db, actor, case_id, review_id)
    review.check_version(row, body.version)
    return await collect(db, row, body.source_ids, await evidence.current_entries(db, row))
