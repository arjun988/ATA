"""Read-only coaching from a completed scripted rehearsal. Never retrieve fresh matter data."""
import re
from datetime import date

from fastapi import HTTPException

from app.services.hearing_questions import keywords


# Only compare a single explicit calendar date on each side. Avoid inferring
# day/month order from slash dates, or matching dates across unrelated events.
_DATE = re.compile(r"(?<!\w)(?:(\d{4})-(\d{2})-(\d{2})|(\d{1,2})\s+"
                   r"(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|"
                   r"Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+(\d{4}))(?!\w)", re.I)
_MONTHS = "jan feb mar apr may jun jul aug sep oct nov dec".split()


def dated_event(text):
    matches = list(_DATE.finditer(text))
    if len(matches) != 1:
        return None
    match = matches[0]
    year, month, day, d, name, y = match.groups()
    try:
        value = date(int(y), _MONTHS.index(name.lower()[:3]) + 1, int(d)) if name else date(
            int(year), int(month), int(day))
    except ValueError:
        return None
    before = re.split(r"[.!?।\n]", text[:match.start()])[-1][-90:]
    after = re.split(r"[.!?।\n]", text[match.end():])[0][:90]
    terms = keywords(before + " " + after) - {"date", "dated", "record", "there", "were", "been", "also"}
    return value, terms, (before + match.group() + after).strip()


def excerpt(text):
    if len(text) <= 280:
        return text
    head = text[:280]
    stop = max(head.rfind(mark) for mark in (". ", "? ", "! ", "। ", "\n"))
    return (head[:stop + 1] if stop >= 80 else head.rsplit(" ", 1)[0]).rstrip() + "…"


def build(session):
    if not session["finished"]:
        raise HTTPException(409, "Finish the rehearsal before opening the debrief.")
    refs = {str(r["id"]): r for r in session["references"]}
    used = set()
    findings, outline = [], []
    opposing = session["mode"] == "opposing"
    sections = [
        ("Opening premise", "Name the premise most open to challenge and how you will defend it.") if opposing
        else ("Order and urgency", "State the order in one sentence and explain why it is needed now."),
        ("Competing interpretation", "Give the other reading first, then the fact that favours yours.") if opposing
        else ("Disputed test", "Identify the test and connect its disputed element to one fact."),
        ("Record", "Identify the exact passage and explain what it establishes."),
        ("Counter-authority", "Name the strongest contrary authority and explain the distinction."),
        ("Safeguards", "Offer a specific safeguard and explain how it would work.") if opposing
        else ("Fallback order", "Give the operative words of a narrower order."),
    ]

    def flag(kind, number, reason, next_step, ids=(), **evidence):
        findings.append(dict(kind=kind, number=number, reason=reason, next_step=next_step,
                             reference_ids=list(ids), **evidence))

    for turn in session["turns"]:
        n, ids = turn["number"], turn["reference_ids"]
        title, cue = sections[n - 1]
        outline.append(dict(number=n, title=title, cue=cue, excerpt=excerpt(turn["answer"]), reference_ids=ids))
        if turn["action"] == "skip":
            extra = " Include the extra challenge." if turn["interruption"] or turn["followup"] else ""
            flag("skipped", n, "Question skipped", cue + extra)
        elif len(turn["answer"].split()) < 6:
            flag("brief", n, "Response under six words", cue)
        used.update(ids)
        if n in (3, 4):
            kind = "record" if n == 3 else "authority"
            if not any(refs[i]["kind"] == kind for i in ids):
                candidates = [i for i, r in refs.items() if r["kind"] == kind]
                flag(kind, n, "No record passage linked" if n == 3 else "No authority linked",
                     ("Review these retained passages for relevance. " if candidates else
                      "Locate and verify a source before practising again. ") + cue, candidates)
            elif n == 4 and not any(refs[i]["kind"] == kind and refs[i]["stance"] == "adverse" for i in ids):
                flag("stance", n, "No linked authority marked adverse", "Check whether the cited material "
                     "covers the opposing argument. Explain the strongest contrary reading.", ids)
        answer = dated_event(turn["answer"])
        for i in ids:
            ref = refs[i]
            if not answer or ref["kind"] != "record":
                continue
            source = dated_event(ref["quote"])
            if source and source[0] != answer[0] and len(answer[1] & source[1]) >= 2:
                flag("date", n, f"Different dates in the answer and R{ref['number']}",
                     "Check whether both passages describe the same event. Verify the date against the original.",
                     [i], answer_excerpt=answer[2], source_excerpt=source[2])

    for i, ref in refs.items():
        if ref["stance"] == "adverse" and i not in used:
            flag("adverse", 4 if ref["kind"] == "authority" else 3,
                 f"No answer cites adverse passage R{ref['number']}",
                 "Decide whether this passage changes your position and rehearse a response.", [i])
        if i in used and ref["source"].get("needs_review_pages"):
            n = next(t["number"] for t in session["turns"] if i in t["reference_ids"])
            flag("quality", n, f"Check the extraction for R{ref['number']}",
                 "Compare the retained wording with the original page before quoting it.", [i])

    return dict(version=session["version"], findings=findings, outline=outline, cited=len(used))
