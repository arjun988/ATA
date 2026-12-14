"""Render a bounded snapshot in memory. All user and model text stays literal."""
from datetime import datetime, timezone
from io import BytesIO

from fastapi import HTTPException
from openpyxl import Workbook
from openpyxl.cell.cell import ILLEGAL_CHARACTERS_RE
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter


def table(book, title, headers, widths, rows, freeze="A2"):
    sheet = book.create_sheet(title)
    sheet.freeze_panes = freeze
    sheet.sheet_view.showGridLines = False
    sheet.sheet_properties.tabColor = "997135" if title in ("Generated", "Claims") else "245B59"
    for i, width in enumerate(widths, 1):
        sheet.column_dimensions[get_column_letter(i)].width = width
    for r, values in enumerate([headers, *rows], 1):
        height = 1
        for col, value in enumerate(values, 1):
            if value is None:
                continue
            if not isinstance(value, (int, bool)):
                value = str(value)
                if ILLEGAL_CHARACTERS_RE.search(value) or "\ufffe" in value or "\uffff" in value or len(value.encode("utf-16-le")) > 65534:
                    raise HTTPException(422, f"{title} contains text Excel cannot preserve. Check the selected records.")
                height = max(height, sum(1 + len(line) // (widths[col-1] - 3) for line in value.splitlines()))
            cell = sheet.cell(r, col, value)
            if isinstance(value, str):
                cell.data_type = "s"
            cell.alignment = Alignment(wrap_text=True, vertical="top")
            if r == 1:
                cell.font = Font(name="Calibri", bold=True, color="FFFFFF")
                cell.fill = PatternFill("solid", fgColor="193B45")
            elif r % 2 == 0:
                cell.fill = PatternFill("solid", fgColor="EFF5F5")
        sheet.row_dimensions[r].height = min(390, max(32, 16 * height + 7))
    if rows and title != "Working copy":
        sheet.auto_filter.ref = sheet.dimensions


def joined(values):
    return ", ".join(map(str, values))


def manual(book, grid, cite):
    questions = grid["questions"]
    table(book, "Questions", ["Column", "Label", "Current prompt", "Format", "Question ID"], [14, 34, 75, 18, 40],
          [(f"Q{i}", q["label"], q["prompt"], q["answer_type"], q["id"]) for i, q in enumerate(questions, 1)])
    by_pair = {(c["source_id"], str(c["question_id"])): c for c in grid["cells"]}
    matrix, details = [], []
    for source in grid["sources"]:
        values = [source["filename"], source["id"]]
        for i, q in enumerate(questions, 1):
            cell = by_pair.get((source["id"], q["id"]))
            if not cell:
                values.append("[unanswered]")
                continue
            status = cell["status"]
            display = cell["answer"] or f"[{status}]"
            values.append("[Question changed] " + display if cell["stale"] else display)
            details.append([source["filename"], f"Q{i}", status, cell["answer"], cell["notes"], cell["stale"],
                            cell["question"]["prompt"], cell["question"]["label"], cell["question"]["answer_type"],
                            cell["review_version"], cell["id"], source["id"], q["id"], cell["created_at"].isoformat()])
            for ref in cell["citations"]:
                cite("Manual", cell["id"], source["id"], ref)
        matrix.append(values)
    table(book, "Answer grid", ["Document", "Source ID", *[f'Q{i} · {q["label"]}' for i, q in enumerate(questions, 1)]],
          [35, 40] + [38] * len(questions), matrix, "B2")
    table(book, "Manual", ["Document", "Column", "State", "Manual answer", "Reviewer notes", "Question changed",
          "Prompt at save", "Label at save", "Format", "Review revision", "Cell ID", "Source ID", "Question ID", "Saved"],
          [32, 12, 20, 48, 42, 18, 52, 28, 17, 14, 40, 40, 40, 32], details)


def evidence(book, entries, cite):
    rows, events = [], []
    for entry in entries:
        c = entry["content"]
        row = [c["event_date"], c["date_precision"], c["date_text"], c["kind"], c["title"], c["detail"], c["topic"],
               c["notes"], entry["origin"]["kind"], (entry["origin"].get("candidate") or {}).get("check"),
               entry["linked_changed"], joined(f'{l["entry_id"]} v{l["revision"]}' for l in entry["links"]),
               joined(s["id"] for s in entry["source_refs"]), entry["id"], entry["revision"], entry["review_version"],
               entry["saved_at"].isoformat()]
        rows.append(row)
        if c["kind"] == "event":
            events.append(row)
        for ref in entry["citations"]:
            cite("Confirmed", entry["id"], ref["source_id"], ref)
    # Match the register's stable ID tie-break for same-day and undated events.
    events.sort(key=lambda r: (r[0] is None, r[0] or "", str(r[13])))
    for title, records in (("Confirmed", rows), ("Chronology", events)):
        table(book, title, ["Date (ISO)", "Precision", "Original date", "Kind", "Title", "Detail", "Topic", "Reviewer notes",
              "Origin", "Local check", "Links changed", "Linked IDs at save", "Source IDs", "Entry ID", "Entry version",
              "Review revision", "Saved"], [18, 18, 26, 18, 36, 58, 25, 40, 20, 23, 18, 45, 41, 40, 14, 15, 32], records)


def generated(book, run, cite):
    questions = {q["id"]: q for q in run["scope"]["questions"]}
    names = {s["id"]: s["filename"] for s in run["scope"]["sources"]}
    pairs, claims, decisions = [], [], []
    for item in run["items"]:
        ref, source = item["id"], item["source_id"]
        q = questions[str(item["question_id"])]
        result = item["result"] or {}
        coverage = result.get("coverage") or {}
        pairs.append([names[str(source)], q["label"], q["prompt"], item["question_changed"], item["state"],
                      result.get("status"), item["error_code"] or result.get("reason"), coverage.get("sent_characters"),
                      coverage.get("source_characters"), coverage.get("full_retained_text"),
                      (item["decision"] or {}).get("status", "unreviewed"), ref, source, q["id"]])
        for n, claim in enumerate(result.get("claims", []), 1):
            claims.append([ref, n, claim["text"], joined(c["id"] for c in claim["citations"])])
            for c in claim["citations"]:
                cite("Generated", ref, source, c)
        d = item["decision"]
        if d:
            decisions.append([ref, d["status"], d["answer"], d["notes"], joined(d["citation_ids"]), d["number"],
                              d["review_version"], d["id"], d["created_at"].isoformat(), item["question_changed"]])
            for c in d["citations"]:
                cite("Decisions", d["id"], source, c)
    table(book, "Generated", ["Document", "Label", "Run prompt", "Question changed", "Pair state", "Suggestion state",
          "Reason", "Sent chars", "Source chars", "Full text sent", "Human decision", "Pair ID", "Source ID", "Question ID"],
          [30, 24, 48, 18, 16, 18, 30, 14, 14, 16, 19, 40, 40, 40], pairs)
    table(book, "Claims", ["Pair ID", "Claim", "Generated suggestion · verify interpretation", "Citation IDs"],
          [40, 12, 75, 25], claims)
    table(book, "Decisions", ["Pair ID", "Decision", "Reviewed answer", "Reviewer notes", "Selected citations", "Version",
          "Review revision", "Decision ID", "Saved", "Question changed"], [40, 18, 52, 45, 24, 13, 15, 40, 32, 18], decisions)


def render(data):
    book = Workbook()
    book.remove(book.active)
    sections = [label for key, label in (("grid", "Manual answer grid"), ("evidence", "Confirmed evidence and chronology"),
                ("run", "Generated suggestions and decisions")) if data[key] is not None]
    summary = [["Review", data["title"]], ["Review ID", data["review_id"]], ["Revision", data["version"]],
               ["Sections", joined(sections)],
               ["Created UTC", datetime.now(timezone.utc).isoformat()],
               ["Handling", "Private working copy. Keep secure. Check quotations, gaps and interpretations before relying on it."],
               ["Scope", "Current saved sections only. Manual answers and reviewer decisions are independent. Conflicts remain unresolved."],
               ["References", "Match IDs across sheets. Offsets count Unicode characters from zero, end excluded. Pages are physical. Unknown dates sort last."],
               ["Limitations", "Check changed questions and links. Missing matches do not establish absence. Expand long cells to read in full."]]
    run = data["run"]
    if run:
        summary.extend([["Generated run", run["id"]], ["Run state", run["state"]], ["Run revision", run["review_version"]],
                        ["Model", run["scope"]["model"]], ["Run error", run["error_code"]]])
    summary.extend([k.replace("_", " ").capitalize(), v] for k, v in data["counts"].items())
    table(book, "Working copy", ["A.T.A.   /   Review Desk", "Private working copy"], [29, 90], summary)
    citations = []

    def cite(section, owner, source, ref):
        citations.append([section, owner, ref.get("id"), data["sources"][str(source)]["filename"],
                          joined(ref.get("pages", [])) or "Unavailable", ref["start"], ref["end"], ref["quote"], source])

    if data["grid"] is not None:
        manual(book, data["grid"], cite)
    if data["evidence"] is not None:
        evidence(book, data["evidence"], cite)
    if run:
        generated(book, run, cite)
    table(book, "Citations", ["Section", "Record / pair ID", "Citation", "Document", "Physical pages", "Start", "End",
          "Exact excerpt", "Source ID"], [18, 40, 13, 30, 20, 12, 12, 72, 40], citations)
    table(book, "Sources", ["Document", "Source ID", "Upload version", "Page mapping", "Pages to check", "Snapshot SHA-256"],
          [38, 40, 17, 18, 30, 68], [[s["filename"], key, s["version"], s["pages"], joined(s["gaps"]), s["fingerprint"]]
                                    for key, s in data["sources"].items()])
    out = BytesIO()
    book.save(out)
    return out.getvalue()
