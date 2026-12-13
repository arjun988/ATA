"""Bounded local extraction worker. No AI, network calls or application configuration."""
import json
import subprocess
import sys
from pathlib import Path


def extract(path, kind, mode, languages):
    from pypdf import PdfReader
    pages, chunks, position = [], [], 0

    def add(number, text, method):
        nonlocal position
        text = text.replace("\x00", "")
        if position + len(text) > 200_000:
            raise ValueError("Extracted text exceeds 200,000 characters; no upload was saved")
        if chunks:
            chunks.append("\n\n"); position += 2
        start = position
        chunks.append(text); position += len(text)
        pages.append({"number": number, "start": start, "end": position,
            "method": method, "state": "text" if text.strip() else "needs_review"})

    def ocr(image):
        result = subprocess.run(["tesseract", str(image), "stdout", "-l", languages],
            capture_output=True, timeout=20, check=True)
        return result.stdout.decode("utf-8", errors="strict").strip()

    if kind == "txt":
        text = path.read_text(encoding="utf-8-sig").replace("\x00", "")
        if len(text) > 200_000:
            raise ValueError("Text exceeds 200,000 characters")
        return {"extracted_text": text, "pages": [], "page_locations_available": False,
            "extraction": {"engine": "utf8", "ocr_language": None, "needs_review_pages": []}}
    if kind == "pdf":
        reader = PdfReader(path)
        if reader.is_encrypted:
            raise ValueError("Encrypted PDFs must be unlocked before upload")
        if not 0 < len(reader.pages) <= 50:
            raise ValueError("Use a PDF with 1 to 50 pages")
        if mode == "all" and len(reader.pages) > 10:
            raise ValueError("OCR all-pages mode supports at most 10 pages per upload")
        ocr_count = 0
        for number, page in enumerate(reader.pages, 1):
            try:
                text = page.extract_text() or ""
                method = "pdf_text"
            except Exception:
                text, method = "", "extraction_failed"
            if mode == "all" or (mode == "missing" and not text.strip()):
                ocr_count += 1
                if ocr_count > 10:
                    raise ValueError("More than 10 pages need OCR; split the file into smaller uploads")
                prefix = path.parent / "ocr-page"
                subprocess.run(["pdftoppm", "-f", str(number), "-l", str(number), "-scale-to", "2400",
                    "-singlefile", "-png", str(path), str(prefix)], capture_output=True, check=True, timeout=15)
                text, method = ocr(prefix.with_suffix(".png")), "local_ocr"
            add(number, text, method)
    else:
        if mode == "none":
            raise ValueError("Select local OCR to prepare an image")
        add(1, ocr(path), "local_ocr")
    return {"extracted_text": "".join(chunks), "pages": pages, "page_locations_available": True,
        "extraction": {"engine": "local_pdf_ocr", "ocr_language": languages if mode != "none" else None,
            "needs_review_pages": [p["number"] for p in pages if p["state"] != "text"]}}


if __name__ == "__main__":
    try:
        # Linux development/container worker limits; the parent also enforces a wall timeout.
        import resource
        resource.setrlimit(resource.RLIMIT_AS, (1536 * 1024 * 1024,) * 2)
        resource.setrlimit(resource.RLIMIT_CPU, (100, 100))
        resource.setrlimit(resource.RLIMIT_FSIZE, (40 * 1024 * 1024,) * 2)
        value = extract(Path(sys.argv[1]), sys.argv[2], sys.argv[3], sys.argv[4])
        Path(sys.argv[5]).write_text(json.dumps(value, ensure_ascii=False), encoding="utf-8")
    except ValueError as exc:
        # Only explicitly generated validation messages; no source snippets or parser errors.
        allowed = ("Extracted text", "Text exceeds", "Encrypted PDFs", "Use a PDF", "OCR all-pages", "More than 10", "Select local")
        message = str(exc) if str(exc).startswith(allowed) else "Could not decode this file"
        Path(sys.argv[5]).write_text(json.dumps({"error": message}), encoding="utf-8")
        sys.exit(1)
    except Exception:
        Path(sys.argv[5]).write_text(json.dumps({"error": "Local extraction failed or exceeded its limits; no upload was saved"}), encoding="utf-8")
        sys.exit(1)
