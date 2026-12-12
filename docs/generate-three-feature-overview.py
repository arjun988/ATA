"""Generate the team overview PDF; no application tests or network calls."""
from pathlib import Path
from reportlab.pdfgen import canvas
from reportlab.lib.colors import HexColor, white
from reportlab.lib.styles import ParagraphStyle
from reportlab.platypus import Paragraph, Frame, Spacer, Table, TableStyle
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "output/pdf/ATA-three-feature-team-overview.pdf"
for name, file in [("Cal", "calibri.ttf"), ("CalB", "calibrib.ttf"), ("CalI", "calibrii.ttf")]:
    pdfmetrics.registerFont(TTFont(name, str(Path("C:/Windows/Fonts") / file)))
pdfmetrics.registerFontFamily("Cal", normal="Cal", bold="CalB", italic="CalI", boldItalic="CalB")
INK, MUTED, TEAL, GOLD, LINE, PALE = [HexColor(x) for x in ["#203239", "#56696E", "#245D60", "#AE894C", "#D7E0DF", "#EFF4F2"]]
W, H = 595.28, 841.89
BODY = ParagraphStyle("body", fontName="Cal", fontSize=11, leading=14.6, textColor=INK, spaceAfter=7)
INTRO = ParagraphStyle("intro", parent=BODY, fontSize=13, leading=17.3, textColor=MUTED, spaceAfter=13)
TITLE = ParagraphStyle("title", parent=BODY, fontName="CalB", fontSize=30, leading=32, spaceAfter=12)
HEAD = ParagraphStyle("head", parent=BODY, fontName="CalB", fontSize=13, leading=16, textColor=TEAL, spaceBefore=9, spaceAfter=6)
SMALL = ParagraphStyle("small", parent=BODY, fontSize=9, leading=12, textColor=MUTED, spaceAfter=5)
LABEL = ParagraphStyle("label", parent=SMALL, fontName="CalB", fontSize=9, textColor=TEAL, spaceAfter=8)

def p(text, style=BODY):
    return Paragraph(text, style)

def section(title, text):
    return [p(title, HEAD), p(text)]

def box(title, text):
    t = Table([[p(title, LABEL)], [p(text)]], colWidths=[499.28])
    t.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, -1), PALE), ("LEFTPADDING", (0, 0), (-1, -1), 13), ("RIGHTPADDING", (0, 0), (-1, -1), 13), ("TOPPADDING", (0, 0), (-1, 0), 10), ("BOTTOMPADDING", (0, -1), (-1, -1), 10)]))
    return [t, Spacer(1, 9)]

def page(c, n, label, title, intro, content):
    c.setFillColor(white); c.rect(0, 0, W, H, stroke=0, fill=1)
    c.setFillColor(TEAL); c.rect(0, H-9, W, 9, stroke=0, fill=1)
    c.setFillColor(INK); c.setFont("CalB", 15); c.drawString(48, H-43, "A.T.A.")
    c.setFont("Cal", 9); c.setFillColor(MUTED); c.drawRightString(W-48, H-42, "TEAM PRODUCT BRIEF  /  06 DEC 2026")
    c.setStrokeColor(LINE); c.line(48, 48, W-48, 48)
    c.setFont("Cal", 9); c.drawString(48, 32, "Awaaz · Tathya · Adhikar  |  Firm workspace")
    c.drawRightString(W-48, 32, f"{n:02d} / 05")
    story = [p(label, LABEL), p(title, TITLE), p(intro, INTRO), *content]
    frame = Frame(48, 66, W-96, H-137, leftPadding=0, rightPadding=0, topPadding=0, bottomPadding=0)
    frame.addFromList(story, c)
    if story:
        raise RuntimeError(f"Page {n} overflow: {len(story)} blocks remain")
    c.showPage()

pages = [
    ("01  /  THE PRODUCT", "From matter activity<br/>to usable firm knowledge.",
     "Three connected areas for a law firm's working day: capture what happened, find what the firm knows, and prepare the next draft.", [
        *box("VOICE MATTER COCKPIT  /  CAPTURE & COORDINATE", "Turn meeting and hearing notes into reviewed debriefs, team tasks, recorded time, and client-update drafts. Keep manually checked court information beside the matter."),
        *box("FIRM VAULT  /  FIND & REUSE", "Build a permission-controlled library of deliberately published firm material. Search it, read exact source passages, and reuse knowledge with its version and context visible."),
        *box("DRAFTING STUDIO  /  PREPARE & REFINE", "Start from a published firm template, write or dictate a private matter draft, recover saved revisions, and download a working copy. Assisted drafting and Word integration are next."),
        *section("Why a firm would use it", "Lawyers often repeat the same information across notes, follow-ups, research, and drafts. A.T.A. aims to reduce that repeated entry and make each reviewed decision easier to trace. Partners get clearer matter records; associates get a consistent place to prepare work; knowledge owners control what becomes reusable."),
        *section("One working example", "After a hearing, an associate records a debrief in the <b>Cockpit</b>, creates the required follow-up, checks a relevant published precedent in the <b>Vault</b>, and prepares a matter-linked document in <b>Studio</b>. These are deliberate user actions; there is no automatic pipeline that shares private notes or inserts Vault material into a draft."),
        p("<b>Current snapshot:</b> Cockpit's manual scope and all planned Vault slices are implemented locally. Studio is implemented through Phase 2B and is still in progress. This brief separates delivered capability from planned work; it is not a production-readiness certification.", SMALL),
     ]),
    ("02  /  VOICE MATTER COCKPIT", "Keep the matter<br/>moving after every hearing.",
     "A matter-centred workspace for recording activity and turning reviewed notes into the next useful actions.", [
        *section("Who uses it - and why", "Associates capture details while they are fresh. Partners review the shared record and follow-up work. The team spends less time reconstructing what happened from separate messages, notebooks, and memory."),
        *section("What it has today", "<b>Diary and debrief:</b> typed or dictated notes, private draft recovery, structured suggestions, explicit review and approval, and retained history.<br/><br/><b>Matter tasks:</b> create work directly or from approved follow-ups; choose an eligible teammate, due date, priority, and status.<br/><br/><b>Time records:</b> enter actual minutes, work date, narrative, and billable choice. Self-approve a private entry to share it; corrections and voids keep history.<br/><br/><b>Client updates:</b> prepare email wording manually or with suggestions from an approved debrief. Review the recipient and exact text, approve, then copy it.<br/><br/><b>Manual court tracker:</b> record case/CNR details, reported hearing dates, cause-list notes, order references, and status observations with the source and time checked."),
        *box("HOW SOMEONE USES IT", "Open the matter → record and correct notes → review the debrief → separately create tasks, record actual time, or draft a client update → check an official court source and save the observation."),
        *section("What can come next", "Authorized court-data connections; reviewed hearing/order alerts; calendar and team notifications; multiple court proceedings per matter; retained order documents and reviewed extraction. Client-email delivery and billing exports are separate future integrations."),
        p("<b>Current boundaries:</b> court tracking is manual because no court-data API is connected. Refresh reloads saved records, not live court information. Client-update approval does not send email. Recorded minutes are not invoices. Approving a debrief does not automatically assign work or contact a client.", SMALL),
     ]),
    ("03  /  FIRM VAULT", "Make firm knowledge<br/>findable and reusable.",
     "A controlled library for retained text publications, with answers that lead people back to the source.", [
        *section("Who uses it - and why", "Associates look for relevant prior work and source passages. Partners and knowledge owners curate useful material for the right audience. The value is faster reuse with visible provenance, rather than relying on someone to remember a filename or forward a document."),
        *section("What it has today", "<b>Collections and access:</b> private, selected-team, or organization collections, with owner-managed viewer/editor access, ownership transfer, archive, and restore.<br/><br/><b>Reviewed publication:</b> select an eligible saved source or upload; inspect the extracted text and intended audience; explicitly publish a retained text copy.<br/><br/><b>Document lifecycle:</b> immutable publication versions, current and historical reading, source context, and reasoned withdrawal.<br/><br/><b>Search:</b> permission-filtered keyword retrieval across eligible current publications. Results expose coverage limits rather than claiming exhaustive discovery.<br/><br/><b>Answer from sources:</b> original quoted passages with publication/version citations and a reader for the surrounding evidence. Optional semantic search and AI synthesis are implemented as opt-ins, but disabled locally."),
        *box("HOW SOMEONE USES IT", "Choose a collection → review and publish the intended text → search a question or phrase → read the matching quotation and its surrounding context → decide whether it is suitable for the current matter."),
        *section("What can come next", "A controlled firm pilot, better evidence on retrieval quality with real permitted documents, and broader file-format/accessibility acceptance. Optional semantic search and AI synthesis can be evaluated after provider/data approval. A larger persistent search index is a possible later improvement if library size requires it."),
        p("<b>Current boundaries:</b> this publishes extracted text, not a guarantee of complete original-file transcription. Retained copies survive source deletion until withdrawn. Search is bounded and may miss relevant material. A valid quotation does not establish that an AI interpretation or legal conclusion is correct. Existing upload analysis may use the configured provider.", SMALL),
     ]),
    ("04  /  DRAFTING STUDIO", "Start consistently.<br/>Keep control of the wording.",
     "A private matter-drafting workspace built around published firm templates, reviewed dictation, and saved revisions.", [
        *section("Who uses it - and why", "Firm admins maintain reusable templates and style instructions. Associates prepare their own matter drafts without starting from a blank page. The workflow supports consistency while preserving the author's ability to review changes and recover earlier saved wording."),
        *section("What it has today - through Phase 2B", "<b>Firm templates:</b> organization-owned templates, version history, explicit publication, and published-template previews. An unpublished edit does not silently change the template everyone sees.<br/><br/><b>Private matter drafts:</b> start from a published template or write directly; retain the chosen template snapshot, instructions, wording, and saved revisions. Drafts remain author-private within matter-access rules.<br/><br/><b>Dictation:</b> explicitly start browser speech recognition, review captured text, then insert it into instructions or draft wording. This does not translate or generate a legal draft.<br/><br/><b>Save and recover:</b> private autosave, manual saves, revision browsing/restoration, archive/restore, and comparison with the latest saved copy after a conflict.<br/><br/><b>Working-copy download:</b> export the reviewed saved revision as Word or Markdown, labelled private and unapproved, with revision provenance."),
        *box("HOW SOMEONE USES IT", "Choose a matter and template → write or dictate into a review buffer → insert only the intended text → save and review revisions → download the saved working copy for further review."),
        *section("What comes next", "<b>Phase 3:</b> opt-in firm-style drafting suggestions, separate review/apply controls, source-linked citation checks, and reviewed old-to-new legal-code suggestions.<br/><b>Phase 4:</b> a Microsoft Word task pane with explicit document insertion/replacement, followed by final functional and document-compatibility validation."),
        p("<b>Current boundaries:</b> Studio's assisted drafting, citation review, and Word add-in are not implemented yet. Downloads are not approved filings and citations remain unverified. Unsynced edits or dictation can be lost. Speech may be processed by the browser's provider. Studio behavioral and export-fidelity tests remain deferred to Phase 4.", SMALL),
     ]),
    ("05  /  ROADMAP & TEAM ALIGNMENT", "What is ready to discuss.<br/>What we build next.",
     "A clear delivery picture for the team, with implemented scope separated from enablement, acceptance, and future product work.", [
        *box("CURRENT DELIVERY", "<b>Cockpit:</b> the seven scoped phases are implemented, with manual court tracking.<br/><b>Vault:</b> all five implementation slices are complete; keyword retrieval and quoted-source answers are the local defaults.<br/><b>Studio:</b> foundation and workspace phases 1, 2A, and 2B are implemented. Two major phases remain."),
        *section("Recommended next sequence", "<b>1. Complete Studio Phase 3.</b> Add assisted suggestions and citation/code review without silently replacing authored wording.<br/><br/><b>2. Complete Studio Phase 4.</b> Add Word integration, then run the deferred functional, permission, recovery, and document-fidelity checks.<br/><br/><b>3. Run a controlled firm pilot.</b> Use a small approved document set and real role-based workflows to assess relevance, usability, and operational readiness before wider rollout."),
        *section("Later product opportunities", "For Studio: clause libraries with fallback positions, redlining against a preferred standard, and a dedicated vernacular-to-English workflow. Across A.T.A.: a Review Desk, a Hearing Prep Simulator, email/calendar connections, billing exports, and consent-based meeting capture remain later scopes. These are roadmap directions, not shipped features or dated commitments."),
        *section("Shared rules across the three areas", "Each firm's super admin manages only that organization. Organization or administrator status does not bypass private matters, restricted collections, or author-private Studio drafts. Publishing, sharing, approving, and applying suggestions are distinct actions. Human review remains necessary before relying on legal output or using a working copy externally."),
        p("<b>Evidence behind this snapshot:</b> the Vault checkpoint recorded 137 passing backend tests, production builds, selected browser workflows, and a synthetic database-only restore; coverage includes earlier Cockpit suites. Studio syntax/type checks and its production build passed, but behavioral tests remain deferred. These results do not establish complete security, live-provider quality, or production readiness.", SMALL),
        p("<b>Repository basis:</b> docs/TEAM-HANDOFF.md; docs/VAULT-2B-HANDOFF.md; docs/VAULT-PILOT-CHECKLIST.md; docs/DRAFTING-STUDIO-PLAN.md; docs/DRAFTING-STUDIO-2B-HANDOFF.md. Status as of 6 December 2026, branch backend-global. This brief describes the recorded local implementation; it does not claim new application validation.", SMALL),
     ]),
]

OUT.parent.mkdir(parents=True, exist_ok=True)
c = canvas.Canvas(str(OUT), pagesize=(W, H))
c.setTitle("A.T.A. | Cockpit, Firm Vault & Drafting Studio")
c.setAuthor("A.T.A.")
c.setSubject("Team overview: purpose, usage, implemented capabilities and future roadmap")
for n, (label, title, intro, blocks) in enumerate(pages, 1):
    page(c, n, label, title, intro, blocks)
c.save()
print(OUT)
