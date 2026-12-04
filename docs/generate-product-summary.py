"""Rebuild the two-page delivery summary. No application tests or external calls."""
from pathlib import Path
from reportlab.pdfgen import canvas
from reportlab.lib.colors import HexColor, white
from reportlab.lib.styles import ParagraphStyle
from reportlab.platypus import Paragraph, Frame, Spacer, KeepTogether
from reportlab.lib.enums import TA_LEFT

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "output/pdf/ATA-product-summary.pdf"
INK = HexColor("#202D35")
MUTED = HexColor("#58666D")
ACCENT = HexColor("#315D61")
RULE = HexColor("#D8DFDE")
BODY = ParagraphStyle("body", fontName="Helvetica", fontSize=10, leading=14, textColor=INK, spaceAfter=8)
SMALL = ParagraphStyle("small", parent=BODY, fontSize=8.2, leading=11, textColor=MUTED)
H2 = ParagraphStyle("heading", parent=BODY, fontName="Helvetica-Bold", fontSize=12, leading=16, textColor=ACCENT, spaceBefore=11, spaceAfter=7)
TITLE = ParagraphStyle("title", fontName="Helvetica-Bold", fontSize=28, leading=32, textColor=INK, spaceAfter=12)
INTRO = ParagraphStyle("intro", parent=BODY, fontSize=11, leading=16, textColor=MUTED, spaceAfter=14)


def p(text, style=BODY):
    return Paragraph(text, style)


def section(title, text):
    return [p(title, H2), p(text)]


def page(c, number, tag, flowables):
    width, height = 595.28, 841.89
    c.setFillColor(white); c.rect(0, 0, width, height, fill=1, stroke=0)
    c.setFillColor(ACCENT); c.rect(42, height - 48, 26, 3, fill=1, stroke=0)
    c.setFont("Helvetica-Bold", 11); c.setFillColor(INK); c.drawString(42, height - 68, "A.T.A.")
    c.setFont("Helvetica", 8); c.setFillColor(MUTED); c.drawRightString(width - 42, height - 66, "PRODUCT OVERVIEW  /  04 DEC 2026")
    c.setStrokeColor(RULE); c.line(42, 46, width - 42, 46)
    c.setFont("Helvetica", 8); c.drawString(42, 31, "Awaaz · Tathya · Adhikar  |  Local implementation checkpoint")
    c.drawRightString(width - 42, 31, f"{number} / 2")
    frame = Frame(42, 62, width - 84, height - 150, leftPadding=0, rightPadding=0, topPadding=0, bottomPadding=0)
    story = [p(tag.upper(), SMALL), Spacer(1, 8), *flowables]
    frame.addFromList(story, c)
    if story:
        raise RuntimeError(f"Page {number} overflow: {len(story)} blocks. Edit content/layout rather than dropping text.")
    c.showPage()


page_one = [
    p("One matter.<br/>A connected working day.", TITLE),
    p("A.T.A. is a voice-enabled legal workspace for Indian law firms. Its Voice Matter Cockpit turns reviewed meeting or hearing notes into an organized matter record, team actions, recorded time, and client communication drafts.", INTRO),
    *section("Who uses it", "Partners and associates work inside matters. An organization super admin manages their own firm's users and roles; admins and members have narrower permissions. Administrative status does not unlock private matters. Whole-matter editors can contribute; viewers read shared records. Private drafts stay with their author."),
    *section("What the product contains today", "<b>Matter workspace:</b> documents, parties, issues, exhibits, chronology, research/drafting tools, and linked conversations. Existing AI research and analysis remain review aids; source quality and provider configuration affect results.<br/><br/><b>Diary and debrief:</b> type or dictate notes, recover private drafts, request structured suggestions, select/edit them, and explicitly approve. Original notes and approval history are retained.<br/><br/><b>Tasks:</b> create work directly or from an included approved follow-up; choose an eligible teammate, due date, priority, and status. Assignment does not grant new matter access.<br/><br/><b>Time:</b> privately record the work date, actual whole minutes, narrative, and billable choice. Approve your own record to share it; reasoned corrections and voids retain history. Totals show minutes, not invoices.<br/><br/><b>Client updates:</b> write manually or request wording from an approved debrief. Review saved AI suggestions separately, then approve the exact recipient and email text. Copy approved text; A.T.A. does not send it.<br/><br/><b>Court tracker:</b> link case/CNR details and manually record hearing dates, cause-list notes, order links, and status observations with source-check times."),
    *section("A typical daily workflow", "<b>1.</b> Sign in to your organization and open the correct matter.<br/><b>2.</b> After a meeting or hearing, dictate or type a diary note; correct it and save.<br/><b>3.</b> Review structured debrief suggestions and approve only the intended content.<br/><b>4.</b> Create tasks, record actual time, and prepare a client update as separate reviewed actions.<br/><b>5.</b> Check the court source and record any new hearing, cause-list, order, or status information."),
    p("The aim is less repeated entry and a clearer record of who reviewed what. Approving a debrief does not automatically assign work, estimate time, or contact a client.", SMALL),
]

page_two = [
    p("Court tracking now.<br/>A clear path forward.", TITLE),
    p("Phase 7 is a manual tracking foundation, selected because no authorized court-data API is connected. The interface states this explicitly; refreshing A.T.A. reloads saved team records, not court data.", INTRO),
    *section("How the Court tracker is used", "<b>Set up:</b> add one court case per matter using court name/level and a case number or 16-character CNR. A saved court link is optional. CNR syntax is checked; case identity is not independently verified.<br/><br/><b>Check and record:</b> open eCourts or the relevant court portal, complete its search, and inspect the source. Record the observation, event date, source URL/document reference, and the local time you checked it. A hearing report may explicitly say that no next date was provided.<br/><br/><b>Review and correct:</b> matter readers see the report and its source details. Editors can withdraw an incorrect observation with a reason and record another. Original content remains in history. Profile changes start a new revision; older reports do not supply the current hearing summary."),
    *section("What is deliberately not claimed", "There is no live court synchronization, automatic order download, hearing reminder, statutory deadline calculation, or external client-message delivery. A past hearing date asks the team to recheck the source. Source labels and check times are team-reported, not independent certification. Court forms save explicitly; private diary/time/client drafts autosave, but unsynced offline edits can still be lost."),
    *section("What can be added to this feature later", "<b>Authorized data connection:</b> provider access and an agreed data contract, then scheduled refreshes, source timestamps, change detection, retries, and duplicate-safe updates.<br/><b>Reviewed alerts:</b> hearing/order changes, calendar connections, and team notifications with configurable recipients and approval controls.<br/><b>Richer court files:</b> multiple linked court proceedings per matter, retained order documents, cause-list item/bench fields, and reviewed extraction into diary or tasks. These are future work, not currently enabled."),
    *section("Beyond the Cockpit", "The wider roadmap proposes <b>Firm Vault</b> for permission-aware firm knowledge, <b>Drafting Studio</b> for firm-style drafting and Word integration, <b>Review Desk</b> for bulk document review, and a <b>Hearing Prep Simulator</b> for spoken practice. Outlook/Gmail delivery, billing exports, consent-based meeting capture, and enterprise readiness remain separate work."),
    p("<b>Delivery status:</b> local backend-global checkpoint: 69 backend tests passed, plus type checking, cached Docker build, Mailpit verification, and selected browser workflows. See docs/REGRESSION-REPORT.md for gaps and the possible provider-request incident. Live AI quality, full user acceptance, production operations, and security review remain outstanding.", SMALL),
    p('Basis: repository handoff and supplied product roadmap. Official court lookup: <link href="https://services.ecourts.gov.in/ecourtindia_v6/" color="#315D61">eCourts Services</link> (CAPTCHA-based search checked 04 Dec 2026). Court API availability/access must be confirmed before a live integration.', SMALL),
]

OUT.parent.mkdir(parents=True, exist_ok=True)
c = canvas.Canvas(str(OUT), pagesize=(595.28, 841.89))
c.setTitle("A.T.A. - Product and workflow summary")
c.setAuthor("A.T.A.")
page(c, 1, "Purpose / people / workflow", page_one)
page(c, 2, "Court tracking / limits / future additions", page_two)
c.save()
print(OUT)
