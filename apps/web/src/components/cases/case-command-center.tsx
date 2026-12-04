"use client";

import Link from "next/link";
import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import {
  BookOpen,
  CalendarDays,
  ClipboardList,
  Clock3,
  Download,
  FileText,
  FolderOpen,
  Gavel,
  ImageIcon,
  LayoutDashboard,
  Loader2,
  Mail,
  MessageSquare,
  PencilLine,
  Plus,
  Scale,
  Search,
  Trash2,
  Users,
  X,
} from "lucide-react";
import type { CaseDetail, CaseDocument, DraftTemplate, PlaybookSummary } from "@ata/shared-types";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { AnalysisEditor } from "@/components/cases/analysis-editor";
import { MatterDiary } from "@/components/cases/matter-diary";
import { MatterTasks } from "@/components/cases/matter-tasks";
import { MatterTime } from "@/components/cases/matter-time";
import { MatterClientUpdates } from "@/components/cases/matter-client-updates";
import { MatterCourtTracker } from "@/components/cases/matter-court-tracker";
import { TalkExperience } from "@/components/talk/talk-experience";
import { cn } from "@/lib/utils";
import styles from "./matter-canvas.module.css";

const ACCEPT =
  ".pdf,image/*,.jpg,.jpeg,.png,.webp,.gif,.bmp,.tif,.tiff,.heic,.heif,.docx,.pptx,.xlsx,.csv,.eml,.txt";

type CaseTab = "overview" | "diary" | "tasks" | "time" | "updates" | "court" | "vault" | "assist" | "draft" | "analysis" | "sources" | "matter";

const TABS: Array<{ id: CaseTab; label: string; icon: typeof LayoutDashboard }> = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "diary", label: "Diary", icon: BookOpen },
  { id: "tasks", label: "Tasks", icon: ClipboardList },
  { id: "time", label: "Time", icon: Clock3 },
  { id: "updates", label: "Client updates", icon: Mail },
  { id: "court", label: "Court tracker", icon: CalendarDays },
  { id: "vault", label: "Documents", icon: FolderOpen },
  { id: "assist", label: "Assist", icon: MessageSquare },
  { id: "draft", label: "Draft", icon: PencilLine },
  { id: "analysis", label: "Analysis", icon: Gavel },
  { id: "sources", label: "Sources", icon: Scale },
  { id: "matter", label: "Details", icon: Users },
];

function isImage(ct: string) {
  return ct.startsWith("image/");
}

type LiveKind = "idle" | "research" | "precedents" | "treatment" | "ask" | "draft" | "diligence" | "playbook";

export function CaseCommandCenter({
  caseData,
  onRefresh,
  onTalk,
  talking,
  onDeleteCase,
  onUpload,
  uploading,
  onRemoveDoc,
  canEdit,
}: {
  caseData: CaseDetail;
  onRefresh: () => void;
  onTalk: () => void;
  talking: boolean;
  onDeleteCase: () => void;
  onUpload: (files: FileList | null, docKind?: string) => void;
  uploading: boolean;
  onRemoveDoc: (doc: CaseDocument) => void;
  canEdit: boolean;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const assistantRef = useRef<HTMLElement>(null);
  const assistantToggleRef = useRef<HTMLButtonElement>(null);
  const assistantCloseRef = useRef<HTMLButtonElement>(null);
  const assistantTriggerRef = useRef<HTMLElement | null>(null);
  const [compact, setCompact] = useState(false);
  const [tab, setTab] = useState<CaseTab>("overview");
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [assistantView, setAssistantView] = useState<"conversation" | "tools">("conversation");
  const [selectedDocumentId, setSelectedDocumentId] = useState<string | null>(null);
  const [docKind, setDocKind] = useState("evidence");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [liveKind, setLiveKind] = useState<LiveKind>("idle");
  const [live, setLive] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [playbooks, setPlaybooks] = useState<PlaybookSummary[]>([]);
  const [templates, setTemplates] = useState<DraftTemplate[]>([]);
  const [templateId, setTemplateId] = useState("sp_complaint");
  const [partyName, setPartyName] = useState("");
  const [issueTitle, setIssueTitle] = useState("");
  const [strategy, setStrategy] = useState(caseData.strategy || "");
  const [chats, setChats] = useState<Array<{ id: string; title: string; updated_at: string }>>([]);
  const [reviews, setReviews] = useState<
    Array<{ id: string; status: string; title?: string | null; integrity_score?: number | null }>
  >([]);
  const [mode, setMode] = useState<"assist" | "draft">("assist");
  const [sourceQ, setSourceQ] = useState("");
  const [editorHtml, setEditorHtml] = useState("");
  const [editorMd, setEditorMd] = useState("");
  const [wpVersion, setWpVersion] = useState(1);
  const [wpId, setWpId] = useState<string | null>(null);
  const [savingWp, setSavingWp] = useState(false);
  const [grid, setGrid] = useState<{
    columns: Array<{ id: string; label: string }>;
    rows: Array<{
      document_id: string;
      filename: string;
      doc_kind: string;
      verified: boolean;
      fields: Record<string, unknown>;
      summary?: string;
    }>;
  } | null>(null);
  const [showVerification, setShowVerification] = useState(true);
  const [newColLabel, setNewColLabel] = useState("");
  const [procedures, setProcedures] = useState<Array<{ id: string; title: string; pack_type?: string }>>([]);
  const [procSteps, setProcSteps] = useState<Array<{ id?: string; label?: string; status?: string; detail?: string }>>([]);
  const [packType, setPackType] = useState("generic_petition");
  const [mapChips, setMapChips] = useState<Record<string, string>>({});
  const [treatmentExtra, setTreatmentExtra] = useState<Record<string, unknown> | null>(null);

  useEffect(() => {
    const media = window.matchMedia("(max-width: 900px)");
    const update = () => setCompact(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    if (!assistantOpen) return;
    const frame = requestAnimationFrame(() => assistantCloseRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [assistantOpen, assistantView]);

  function openAssistant(view: "conversation" | "tools") {
    assistantTriggerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setAssistantView(view);
    setAssistantOpen(true);
  }

  function closeAssistant() {
    setAssistantOpen(false);
    (assistantTriggerRef.current || assistantToggleRef.current)?.focus();
  }

  useEffect(() => {
    setStrategy(caseData.strategy || "");
  }, [caseData.strategy]);

  useEffect(() => {
    void api.listPlaybooks().then(setPlaybooks).catch(() => setPlaybooks([]));
    void api.listDraftTemplates().then((t) => {
      setTemplates(t);
      if (t[0]) setTemplateId(t[0].id);
    });
    void api.caseConversations(caseData.id).then(setChats).catch(() => setChats([]));
    void api.listReviews().then(setReviews).catch(() => setReviews([]));
    void api.listProcedures().then(setProcedures).catch(() => setProcedures([]));
    void api.getExtractionGrid(caseData.id).then(setGrid).catch(() => setGrid(null));
    void api
      .listWorkProducts(caseData.id)
      .then((rows) => {
        const latest = rows.find((r) => r.kind === "analysis") || rows[0];
        if (latest) {
          setWpId(latest.id);
          setWpVersion(latest.version);
          setEditorHtml(latest.body_html || "");
          setEditorMd(latest.body_markdown || "");
        }
      })
      .catch(() => undefined);
  }, [caseData.id]);

  useEffect(() => {
    if (tab === "vault") {
      void api.getExtractionGrid(caseData.id).then(setGrid).catch(() => undefined);
    }
  }, [tab, caseData.id, caseData.documents.length]);

  const rollup = caseData.rollup;
  const parties = caseData.parties || [];
  const issues = caseData.issues || [];
  const exhibits = caseData.exhibits || [];
  const timeline = caseData.timeline || [];

  useEffect(() => {
    const refs = [...(rollup.provisions || []), ...(rollup.articles || [])].map((x) => x.ref).slice(0, 12);
    if (!refs.length) return;
    void (async () => {
      const next: Record<string, string> = {};
      await Promise.all(
        refs.map(async (ref) => {
          const hits = await api.legalCodeMap(ref).catch(() => []);
          if (hits[0]?.chip) next[ref] = hits[0].chip;
        }),
      );
      if (Object.keys(next).length) setMapChips((m) => ({ ...m, ...next }));
    })();
  }, [rollup.provisions, rollup.articles]);

  const pendingReviews = reviews.filter((r) => r.status === "pending").length;
  const selectedDocument = caseData.documents.find((document) => document.id === selectedDocumentId) || null;

  function selectTab(nextTab: CaseTab) {
    setTab(nextTab);
    if (nextTab === "assist" || nextTab === "draft") {
      openAssistant("tools");
      setMode(nextTab === "draft" ? "draft" : "assist");
    }
  }

  const filteredProvisions = useMemo(() => {
    const q = sourceQ.trim().toLowerCase();
    const list = rollup.provisions || [];
    if (!q) return list;
    return list.filter((p) => `${p.ref} ${p.why || ""}`.toLowerCase().includes(q));
  }, [rollup.provisions, sourceQ]);

  const filteredArticles = useMemo(() => {
    const q = sourceQ.trim().toLowerCase();
    const list = rollup.articles || [];
    if (!q) return list;
    return list.filter((a) => `${a.ref} ${a.why || ""}`.toLowerCase().includes(q));
  }, [rollup.articles, sourceQ]);

  async function runLive(kind: LiveKind, fn: () => Promise<Record<string, unknown>>) {
    setBusy(true);
    setError(null);
    setLiveKind(kind);
    try {
      const result = await fn();
      setLive(result);
      setTab("analysis");
      if (compact) closeAssistant();
      return result;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Action failed");
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function persistAnalysis(opts?: { newVersion?: boolean; title?: string; markdown?: string; html?: string }) {
    if (!canEdit) return;
    const md = opts?.markdown ?? editorMd;
    const html = opts?.html ?? editorHtml;
    if (!md.trim() && !html.trim()) return;
    setSavingWp(true);
    try {
      const wp = await api.saveWorkProduct(caseData.id, {
        title: opts?.title || `${caseData.title} · Analysis`,
        kind: "analysis",
        body_html: html || `<p>${md.replace(/\n/g, "<br/>")}</p>`,
        body_markdown: md,
        new_version: opts?.newVersion,
      });
      setWpId(wp.id);
      setWpVersion(wp.version);
      setEditorHtml(wp.body_html);
      setEditorMd(wp.body_markdown);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Save failed");
    } finally {
      setSavingWp(false);
    }
  }

  async function exportAnalysis() {
    const md = editorMd || liveMarkdown;
    if (!md.trim()) return;
    setBusy(true);
    try {
      await api.exportDocument({
        title: `${caseData.title} · Analysis`,
        body_markdown: md,
        case_id: caseData.id,
        format: "docx",
      });
      const revs = await api.listReviews();
      setReviews(revs);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Export failed");
    } finally {
      setBusy(false);
    }
  }

  async function buildCourtPack() {
    setBusy(true);
    setError(null);
    try {
      await api.createCourtPack(caseData.id, {
        pack_type: packType,
        work_product_id: wpId || undefined,
        include_vault_files: true,
        submit_review: true,
      });
      const revs = await api.listReviews();
      setReviews(revs);
      setTab("matter");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Court pack failed");
    } finally {
      setBusy(false);
    }
  }

  async function onCommand(e: FormEvent) {
    e.preventDefault();
    if (!query.trim()) return;
    const q = query.trim();
    if (mode === "draft") {
      await runLive("draft", () =>
        api.draftDocument({
          template_id: templateId,
          facts: `${caseData.title}\n${caseData.summary || ""}\n${q}`,
          case_id: caseData.id,
          jurisdiction: caseData.jurisdiction || undefined,
        }),
      );
      return;
    }
    const facts =
      caseData.summary ||
      caseData.documents
        .map((d) => d.analysis?.summary)
        .filter(Boolean)
        .slice(0, 3)
        .join("\n") ||
      q;
    await runLive("research", async () => {
      const [research, precedents, ask] = await Promise.all([
        api.deepResearch(q, caseData.jurisdiction || "India"),
        api.findPrecedents(String(facts).slice(0, 4000), q, caseData.jurisdiction || undefined),
        api.askMatter(caseData.id, q),
      ]);
      return { research, precedents, matter_answer: ask };
    });
  }

  const liveMarkdown = useMemo(() => {
    if (!live) return "";
    if (liveKind === "draft" && typeof live.body_markdown === "string") return live.body_markdown;
    if (liveKind === "ask" && typeof live.answer === "string") return live.answer;
    if (liveKind === "playbook" && live.draft && typeof (live.draft as { body_markdown?: string }).body_markdown === "string") {
      return String((live.draft as { body_markdown?: string }).body_markdown);
    }
    if (liveKind === "treatment") {
      const status = String(live.status || live.treatment || "checked");
      const notes =
        typeof live.practice_note === "string"
          ? live.practice_note
          : typeof live.notes === "string"
            ? live.notes
            : typeof live.summary === "string"
              ? live.summary
              : "";
      const cite = String(live.citation || live.name || live.ref || "");
      const peers = Array.isArray(live.related_authorities)
        ? (live.related_authorities as Array<{ name?: string; citation?: string }>)
        : Array.isArray(live.related)
          ? (live.related as Array<{ name?: string; citation?: string }>)
          : [];
      return [
        `## Treatment · ${status}`,
        cite ? `**Citation:** ${cite}` : "",
        notes,
        peers.length
          ? `### Related\n${peers.map((p) => `- ${p.name || ""} ${p.citation || ""}`).join("\n")}`
          : "",
      ]
        .filter(Boolean)
        .join("\n\n");
    }
    if (live.matter_answer && typeof (live.matter_answer as { answer?: string }).answer === "string") {
      const ma = live.matter_answer as { answer?: string };
      const research = live.research as { memo?: string; executive_summary?: string } | undefined;
      const prec = live.precedents as { authorities?: Array<{ name?: string; holding?: string }> } | undefined;
      return [
        `## Matter answer`,
        ma.answer || "",
        research?.executive_summary ? `\n## Research summary\n${research.executive_summary}` : "",
        research?.memo ? `\n### Research memo\n${research.memo}` : "",
        prec?.authorities?.length
          ? `\n## Precedents\n${prec.authorities
              .slice(0, 6)
              .map((a) => `- **${a.name || "Authority"}** — ${a.holding || ""}`)
              .join("\n")}`
          : "",
      ]
        .filter(Boolean)
        .join("\n");
    }
    if (typeof live.memo === "string") return live.memo;
    if (typeof live.executive_summary === "string") return String(live.executive_summary);
    if (typeof live.answer === "string") return String(live.answer);
    if (typeof live.body_markdown === "string") return String(live.body_markdown);
    return "```json\n" + JSON.stringify(live, null, 2).slice(0, 12000) + "\n```";
  }, [live, liveKind]);

  useEffect(() => {
    if (!liveMarkdown || !canEdit) return;
    setEditorMd(liveMarkdown);
    setEditorHtml("");
    void (async () => {
      try {
        const wp = await api.saveWorkProduct(caseData.id, {
          title: `${caseData.title} · ${liveKind}`,
          kind: "analysis",
          body_html: `<p>${liveMarkdown.replace(/\n/g, "<br/>")}</p>`,
          body_markdown: liveMarkdown,
          new_version: true,
        });
        setWpId(wp.id);
        setWpVersion(wp.version);
      } catch {
        /* keep local editor content even if save fails */
      }
    })();
  }, [liveMarkdown, canEdit, caseData.id, caseData.title, liveKind]);

  return (
    <div className={styles.matter}>
      <header className={styles.header}>
        <div className={styles.titleRow}>
          <div className="min-w-0">
            <h1 className={styles.title}>{caseData.title}</h1>
            <p className={styles.context}>
              {caseData.document_count} documents · {issues.length} issues · {exhibits.length} exhibits
              {caseData.jurisdiction ? ` · ${caseData.jurisdiction}` : ""} · {caseData.my_role || "owner"}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button ref={assistantToggleRef} variant="outline" size="sm" onClick={() => assistantOpen && assistantView === "conversation" ? closeAssistant() : openAssistant("conversation")} aria-expanded={assistantOpen && assistantView === "conversation"} aria-controls="matter-assistant">
              <MessageSquare className="h-3.5 w-3.5" /> Conversation
            </Button>
            <Button variant="outline" size="sm" onClick={onRefresh}>
              Refresh
            </Button>
            <Button size="sm" onClick={() => void exportAnalysis()} disabled={busy || !(editorMd || liveMarkdown)}>
              <Download className="h-3.5 w-3.5" /> Export
            </Button>
            <Button variant="ghost" size="icon" onClick={onDeleteCase} disabled={!canEdit} className="text-danger" aria-label="Delete matter">
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        </div>

        <nav className={styles.tabs} aria-label="Matter tools">
          {TABS.filter((t) => !["time", "diary", "tasks", "updates", "court"].includes(t.id) || !caseData.folder_scope).map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => selectTab(t.id)}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "inline-flex shrink-0 items-center gap-2 border-b-2 px-3 py-2.5 text-sm font-medium transition",
                  active
                    ? "border-accent text-accent"
                    : "border-transparent text-muted hover:text-foreground",
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </nav>
      </header>

      {error && <p role="alert" className={styles.error}>{error}</p>}
      <div className={styles.body}>
      <div className={styles.canvas} inert={compact && assistantOpen} aria-hidden={compact && assistantOpen || undefined}>
        {!caseData.folder_scope && <div hidden={tab !== "diary"}>
          <MatterDiary key={caseData.id} caseId={caseData.id} matterTitle={caseData.title} canEdit={canEdit} active={tab === "diary"} />
        </div>}
        {!caseData.folder_scope && <div hidden={tab !== "tasks"}>
          <MatterTasks key={caseData.id} caseId={caseData.id} matterTitle={caseData.title} canEdit={canEdit} active={tab === "tasks"} />
        </div>}
        {!caseData.folder_scope && <div hidden={tab !== "time"}>
          <MatterTime key={caseData.id} caseId={caseData.id} matterTitle={caseData.title} active={tab === "time"} canEdit={canEdit} />
        </div>}
        {!caseData.folder_scope && <div hidden={tab !== "updates"}>
          <MatterClientUpdates key={caseData.id} caseId={caseData.id} matterTitle={caseData.title} active={tab === "updates"} canEdit={canEdit} />
        </div>}
        {!caseData.folder_scope && <div hidden={tab !== "court"}>
          <MatterCourtTracker key={caseData.id} caseId={caseData.id} matterTitle={caseData.title} active={tab === "court"} canEdit={canEdit} />
        </div>}
        {/* OVERVIEW */}
        {tab === "overview" && (
          <div className={styles.overview}>
            <article className={styles.paper}>
              <p className={styles.eyebrow}>Matter overview</p>
              <h2>{caseData.title}</h2>
              <dl className={styles.metadata}>
                <div><dt>Jurisdiction</dt><dd>{caseData.jurisdiction || "Not specified"}</dd></div>
                <div><dt>Status</dt><dd>{caseData.status}</dd></div>
                <div><dt>Updated</dt><dd>{new Date(caseData.updated_at).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}</dd></div>
                <div><dt>Access</dt><dd>{caseData.my_role || "owner"}</dd></div>
              </dl>
              <section className={styles.readingSection}>
                <h3>Summary</h3>
                {caseData.summary ? <p>{caseData.summary}</p> : <p className={styles.quiet}>This matter has no summary yet. Add source documents or start a matter conversation to begin your work.</p>}
              </section>
              {!!rollup.next_steps?.length && <section className={styles.readingSection}>
                <h3>Next steps</h3>
                <ol>{rollup.next_steps.map((step) => <li key={step}>{step}</li>)}</ol>
              </section>}
              {!!timeline.length && <section className={styles.readingSection}>
                <h3>Chronology</h3>
                <ol className={styles.timeline}>{timeline.map((event) => <li key={event.id}><span>{event.event_date || "Undated"}</span><div><strong>{event.title}</strong>{event.description && <p>{event.description}</p>}</div></li>)}</ol>
              </section>}
              <div className={styles.overviewActions}>
                {!caseData.folder_scope && <Button size="sm" variant="outline" onClick={() => selectTab("diary")}><BookOpen size={15} /> Open diary</Button>}
                {!caseData.folder_scope && <Button size="sm" variant="outline" onClick={() => selectTab("tasks")}><ClipboardList size={15} /> Open tasks</Button>}
                {canEdit && !caseData.folder_scope && <Button size="sm" variant="outline" onClick={() => selectTab("time")}><Clock3 size={15} /> Record time</Button>}
                {!caseData.folder_scope && <Button size="sm" variant="outline" onClick={() => selectTab("updates")}><Mail size={15} /> Client updates</Button>}
                {!caseData.folder_scope && <Button size="sm" variant="outline" onClick={() => selectTab("court")}><CalendarDays size={15} /> Court tracker</Button>}
                <Button size="sm" onClick={() => selectTab("vault")}><FolderOpen size={15} /> Open documents</Button>
                <Button size="sm" variant="outline" onClick={() => selectTab("assist")}>Ask about this matter</Button>
              </div>
            </article>
            <section className={styles.matterIndex} aria-label="Matter contents">
              <h2>In this matter</h2>
              <button type="button" onClick={() => selectTab("vault")}><span>Documents</span><span>{caseData.documents.length}</span></button>
              <button type="button" onClick={() => selectTab("sources")}><span>Provisions and articles</span><span>{(rollup.provisions?.length || 0) + (rollup.articles?.length || 0)}</span></button>
              <button type="button" onClick={() => selectTab("matter")}><span>Issues</span><span>{issues.length}</span></button>
              <button type="button" onClick={() => selectTab("matter")}><span>Exhibits</span><span>{exhibits.length}</span></button>
              <p className={styles.queueNote}>{pendingReviews} pending reviews in your review queue</p>
              <h3>Conversations</h3>
              {chats.length ? <ul>{chats.map((chat) => <li key={chat.id}><Link href={`/talk?c=${chat.id}&case=${caseData.id}`}>{chat.title}</Link></li>)}</ul> : <p className={styles.quiet}>No conversations in this matter yet.</p>}
            </section>
          </div>
        )}

        {/* Document text and existing extraction tools */}
        {tab === "vault" && (
          <div className="w-full px-5 py-6 md:px-8">
            <div className="mb-4 flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={!canEdit || uploading}
                onClick={() => fileRef.current?.click()}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-xs font-medium hover:bg-surface-2 disabled:opacity-40"
              >
                {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                Add file
              </button>
              <select
                aria-label="Document type"
                value={docKind}
                onChange={(e) => setDocKind(e.target.value)}
                className="h-9 rounded-lg border border-border bg-surface px-2 text-xs"
              >
                {["evidence", "report", "contract", "order", "fir", "medical", "email", "other"].map((k) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
              </select>
              <input
                ref={fileRef}
                type="file"
                accept={ACCEPT}
                multiple
                className="hidden"
                onChange={(e) => onUpload(e.target.files, docKind)}
              />
              <label className="ml-2 inline-flex items-center gap-2 text-xs text-muted">
                <input
                  type="checkbox"
                  checked={showVerification}
                  onChange={(e) => setShowVerification(e.target.checked)}
                />
                Show verification
              </label>
              {canEdit && (
                <div className="ml-auto flex items-center gap-2">
                  <Input
                    value={newColLabel}
                    onChange={(e) => setNewColLabel(e.target.value)}
                    aria-label="New extraction column"
                    placeholder="Add column"
                    className="h-9 w-36 text-xs"
                  />
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!newColLabel.trim() || !grid}
                    onClick={() =>
                      void (async () => {
                        if (!grid) return;
                        const id = newColLabel.trim().toLowerCase().replace(/\s+/g, "_");
                        const columns = [...grid.columns, { id, label: newColLabel.trim() }];
                        setGrid(await api.patchExtractionGrid(caseData.id, { columns }));
                        setNewColLabel("");
                      })()
                    }
                  >
                    + Col
                  </Button>
                </div>
              )}
              {!canEdit && <p className="ml-auto text-xs text-muted">{timeline.length} timeline events</p>}
            </div>
            <div className={styles.documentWorkspace}>
              <nav className={styles.documentList} aria-label="Matter documents">
                <h2>Documents <span>{caseData.documents.length}</span></h2>
                {!caseData.documents.length && <p className={styles.quiet}>No documents uploaded.</p>}
                {caseData.documents.map((doc) => <div key={doc.id} className={styles.documentRow}>
                  <button type="button" onClick={() => setSelectedDocumentId(doc.id)} aria-current={selectedDocumentId === doc.id ? "true" : undefined}>
                    <FileText size={16} aria-hidden="true" /><span>{doc.filename}</span>
                  </button>
                  {canEdit && <button type="button" onClick={() => onRemoveDoc(doc)} aria-label={'Remove ' + doc.filename} className={styles.removeDocument}><X size={14} /></button>}
                </div>)}
              </nav>
              <article className={styles.paper} aria-label="Document text">
                {selectedDocument ? <><p className={styles.eyebrow}>Extracted text preview</p><h2>{selectedDocument.filename}</h2><p className={styles.previewNote}>Text available from this file. Original formatting may differ.</p>
                  {selectedDocument.extracted_preview ? <div className={styles.documentText}>{selectedDocument.extracted_preview}</div> : <p className={styles.quiet}>No extracted text is available for this document.</p>}
                </> : <><p className={styles.eyebrow}>Document reader</p><h2>{caseData.documents.length ? 'Select a document' : 'No documents yet'}</h2><p className={styles.quiet}>{caseData.documents.length ? 'Choose a file to read its available text alongside matter assistance.' : canEdit ? 'Add a file to begin reviewing this matter’s source material.' : 'Documents added to this matter will appear here.'}</p></>}
              </article>
            </div>
            <details className={styles.gridTools}>
              <summary>Extraction grid</summary>
            <div className="overflow-x-auto rounded-xl border border-border bg-surface">
              <table className="w-full min-w-[720px] text-left text-sm">
                <thead className="border-b border-border bg-surface-2/60 text-[11px] uppercase tracking-[0.08em] text-muted">
                  <tr>
                    <th className="px-4 py-3 font-medium">Name</th>
                    {(grid?.columns || []).map((c) => (
                      <th key={c.id} className="px-3 py-3 font-medium">
                        <span className="inline-flex items-center gap-1">
                          {c.label}
                          {canEdit && (
                            <button
                              type="button"
                              aria-label={"Remove column " + c.label}
                              className="text-muted hover:text-danger"
                              onClick={() =>
                                void (async () => {
                                  if (!grid) return;
                                  const columns = grid.columns.filter((x) => x.id !== c.id);
                                  setGrid(await api.patchExtractionGrid(caseData.id, { columns }));
                                })()
                              }
                            >
                              <X className="h-3 w-3" />
                            </button>
                          )}
                        </span>
                      </th>
                    ))}
                    {showVerification && <th className="px-4 py-3 font-medium">Status</th>}
                    <th className="px-4 py-3 font-medium" />
                  </tr>
                </thead>
                <tbody>
                  {(grid?.rows || []).length === 0 && (
                    <tr>
                      <td colSpan={8} className="px-4 py-14 text-center text-muted">
                        Add files to populate the extraction grid.
                      </td>
                    </tr>
                  )}
                  {(grid?.rows || []).map((row) => {
                    const doc = caseData.documents.find((d) => d.id === row.document_id);
                    return (
                      <tr
                        key={row.document_id}
                        className={cn(
                          "border-b border-border/70 last:border-0",
                          row.verified ? "bg-success/[0.04]" : "bg-danger/[0.03]",
                        )}
                      >
                        <td className="px-4 py-3">
                          <span className="inline-flex items-center gap-2 font-medium">
                            {doc && isImage(doc.content_type) ? (
                              <ImageIcon className="h-3.5 w-3.5 text-rose" />
                            ) : (
                              <FileText className="h-3.5 w-3.5 text-accent" />
                            )}
                            <span className="max-w-[200px] truncate">{row.filename}</span>
                          </span>
                        </td>
                        {(grid?.columns || []).map((c) => (
                          <td key={c.id} className="px-3 py-2">
                            <input
                              disabled={!canEdit}
                              aria-label={row.filename + " — " + c.label}
                              className="w-full min-w-[120px] rounded border border-transparent bg-transparent px-1 py-1 text-xs outline-none hover:border-border focus:border-border"
                              value={String(row.fields?.[c.id] ?? "")}
                              onChange={(e) => {
                                const value = e.target.value;
                                setGrid((g) =>
                                  g
                                    ? {
                                        ...g,
                                        rows: g.rows.map((r) =>
                                          r.document_id === row.document_id
                                            ? { ...r, fields: { ...r.fields, [c.id]: value } }
                                            : r,
                                        ),
                                      }
                                    : g,
                                );
                              }}
                              onBlur={(e) =>
                                void (async () => {
                                  if (!canEdit) return;
                                  setGrid(
                                    await api.patchExtractionGrid(caseData.id, {
                                      cell: {
                                        document_id: row.document_id,
                                        field_id: c.id,
                                        value: e.target.value,
                                      },
                                    }),
                                  );
                                })()
                              }
                            />
                          </td>
                        ))}
                        {showVerification && (
                          <td className="px-4 py-3">
                            {row.verified ? (
                              <span className="text-success">Verified</span>
                            ) : (
                              <span className="text-danger">Pending</span>
                            )}
                          </td>
                        )}
                        <td className="px-4 py-3 text-right">
                          {doc && canEdit && (
                            <button type="button" aria-label={"Remove " + doc.filename} onClick={() => onRemoveDoc(doc)} className="text-muted hover:text-danger">
                              <X className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            </details>
          </div>
        )}

        {/* ANALYSIS — TipTap workspace */}
        {(tab === "analysis" || tab === "draft" || tab === "assist") && (
          <div className="w-full px-5 py-6 md:px-8">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Gavel className="h-4 w-4 text-muted" />
                <p className="text-sm font-semibold">
                  {tab === "draft" ? "Draft" : "Analysis"}{liveKind !== "idle" ? ` · ${liveKind}` : ""}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-md border border-border px-2 py-1 text-[11px] text-muted">
                  Version {wpVersion}
                </span>
                <select
                  aria-label="Court pack type"
                  value={packType}
                  onChange={(e) => setPackType(e.target.value)}
                  className="h-8 rounded-md border border-border bg-surface px-2 text-xs"
                >
                  {[
                    ["fir_complaint", "FIR / complaint"],
                    ["bail", "Bail"],
                    ["legal_notice", "Legal notice"],
                    ["generic_petition", "Generic petition"],
                  ].map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </select>
                <Button size="sm" variant="outline" disabled={!canEdit || busy} onClick={() => void buildCourtPack()}>
                  Build court pack
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!canEdit || savingWp}
                  onClick={() => void persistAnalysis({ newVersion: true })}
                >
                  {savingWp ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                  New version
                </Button>
                <Button size="sm" disabled={!canEdit || savingWp} onClick={() => void persistAnalysis()}>
                  Save
                </Button>
              </div>
            </div>
            {busy && !editorMd && !liveMarkdown && (
              <p className="mb-4 flex items-center gap-2 text-sm text-muted">
                <Loader2 className="h-4 w-4 animate-spin" /> Working the matter…
              </p>
            )}
            {!editorMd && !liveMarkdown && !busy ? (
              <div className="rounded-xl border border-dashed border-border px-6 py-14 text-center">
                <p className="font-medium">No analysis yet</p>
                <p className="mt-1 text-sm text-muted">Run Assist or Draft — results open here in the editor.</p>
                <Button size="sm" className="mt-4" onClick={() => selectTab("assist")}>
                  Go to Assist
                </Button>
              </div>
            ) : (
              <AnalysisEditor
                className={styles.editor}
                contentHtml={editorHtml || undefined}
                contentMarkdown={editorMd || liveMarkdown}
                editable={canEdit}
                onChange={(html, md) => {
                  setEditorHtml(html);
                  setEditorMd(md);
                }}
              />
            )}
            {error && <p className="mt-3 text-xs text-danger">{error}</p>}
          </div>
        )}

        {/* SOURCES */}
        {tab === "sources" && (
          <div className="w-full px-5 py-6 md:px-8">
            <div className="mb-4 flex h-10 items-center gap-2 rounded-lg border border-border bg-surface px-3 text-sm text-muted">
              <Search className="h-4 w-4" />
              <input
                aria-label="Search authorities"
                value={sourceQ}
                onChange={(e) => setSourceQ(e.target.value)}
                placeholder="Search authorities"
                className="w-full bg-transparent outline-none placeholder:text-muted"
              />
            </div>
            {treatmentExtra && (
              <div className="mb-4 rounded-xl border border-border bg-surface px-4 py-3">
                <p className="text-[11px] font-medium uppercase tracking-[0.1em] text-muted">Treatment</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <span className="rounded-md bg-surface-2 px-2 py-1 text-xs font-medium">
                    {String(treatmentExtra.status || "unknown")}
                  </span>
                  {Array.isArray(treatmentExtra.signals) &&
                    (treatmentExtra.signals as Array<{ label?: string }>).slice(0, 6).map((s, i) => (
                      <span key={i} className="rounded-md border border-border px-2 py-1 text-xs">
                        {s.label}
                      </span>
                    ))}
                </div>
                {Array.isArray(treatmentExtra.related_authorities) &&
                  (treatmentExtra.related_authorities as unknown[]).length > 0 && (
                  <ul className="mt-2 space-y-1 text-xs text-muted">
                    {(treatmentExtra.related_authorities as Array<{ name?: string; citation?: string }>)
                      .slice(0, 5)
                      .map((r, i) => (
                        <li key={i}>
                          {r.name} {r.citation}
                        </li>
                      ))}
                  </ul>
                )}
              </div>
            )}
            <p className="text-[11px] font-medium uppercase tracking-[0.1em] text-muted">Authority map</p>
            <ul className="mt-3 space-y-2">
              {filteredProvisions.map((p) => (
                <li key={p.ref} className="rounded-xl border border-border bg-surface px-4 py-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <span className="text-sm font-semibold text-accent">{p.ref}</span>
                      {mapChips[p.ref] && (
                        <span className="ml-2 rounded-md bg-surface-2 px-1.5 py-0.5 text-[10px] text-muted">
                          {mapChips[p.ref]}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      className="text-[10px] font-medium uppercase tracking-wide text-muted hover:text-accent"
                      onClick={() =>
                        void (async () => {
                          const [treat, map] = await Promise.all([
                            api.treatmentCheck(p.ref, p.why || caseData.title),
                            api.legalCodeMap(p.ref).catch(() => []),
                          ]);
                          setTreatmentExtra(treat);
                          if (map[0]?.chip) setMapChips((m) => ({ ...m, [p.ref]: map[0].chip || "" }));
                          setLive(treat);
                          setLiveKind("treatment");
                          setTab("analysis");
                        })()
                      }
                    >
                      Treat
                    </button>
                  </div>
                  {p.why && <p className="mt-1 text-xs text-muted">{p.why}</p>}
                </li>
              ))}
              {filteredArticles.map((a) => (
                <li key={a.ref} className="rounded-xl border border-border bg-surface px-4 py-3">
                  <span className="text-sm font-semibold">{a.ref}</span>
                  {mapChips[a.ref] && (
                    <span className="ml-2 rounded-md bg-surface-2 px-1.5 py-0.5 text-[10px] text-muted">
                      {mapChips[a.ref]}
                    </span>
                  )}
                  {a.why && <p className="mt-1 text-xs text-muted">{a.why}</p>}
                </li>
              ))}
              {!filteredProvisions.length && !filteredArticles.length && (
                <li className="rounded-xl border border-dashed border-border px-4 py-10 text-center text-sm text-muted">
                  Upload evidence in Vault to populate authorities.
                </li>
              )}
            </ul>
            {(rollup.next_steps || []).length > 0 && (
              <div className="mt-8">
                <p className="text-[11px] font-medium uppercase tracking-[0.1em] text-muted">Next steps</p>
                <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm">
                  {rollup.next_steps.map((s) => (
                    <li key={s}>{s}</li>
                  ))}
                </ol>
              </div>
            )}
          </div>
        )}

        {/* MATTER */}
        {tab === "matter" && (
          <div className="grid w-full gap-6 px-5 py-6 md:grid-cols-2 md:px-8 xl:grid-cols-2">
            <div className="rounded-xl border border-border bg-surface p-5">
              <p className="text-[11px] font-medium uppercase tracking-[0.1em] text-muted">Parties</p>
              <ul className="mt-3 space-y-2 text-sm">
                {parties.map((p) => (
                  <li key={p.id}>
                    <span className="font-medium">{p.name}</span>
                    <span className="text-muted"> · {p.role}</span>
                  </li>
                ))}
                {!parties.length && <li className="text-muted">None yet</li>}
              </ul>
              {canEdit && (
                <div className="mt-3 flex gap-2">
                  <Input value={partyName} onChange={(e) => setPartyName(e.target.value)} placeholder="Add party" className="h-9" />
                  <Button
                    size="sm"
                    disabled={!partyName.trim()}
                    onClick={() =>
                      void (async () => {
                        await api.createParty(caseData.id, { name: partyName.trim(), role: "client" });
                        setPartyName("");
                        onRefresh();
                      })()
                    }
                  >
                    +
                  </Button>
                </div>
              )}
            </div>

            <div className="rounded-xl border border-border bg-surface p-5">
              <p className="text-[11px] font-medium uppercase tracking-[0.1em] text-muted">Issues</p>
              <ul className="mt-3 space-y-2 text-sm">
                {issues.map((i) => (
                  <li key={i.id} className="flex items-center justify-between gap-2">
                    <span className="font-medium">{i.title}</span>
                    {canEdit && (
                      <button
                        type="button"
                        className="text-xs text-accent hover:underline"
                        onClick={() =>
                          void runLive("playbook", async () => {
                            const brief = (await api.briefIssue(caseData.id, i.id)) as Record<string, unknown>;
                            onRefresh();
                            return brief;
                          })
                        }
                      >
                        Brief
                      </button>
                    )}
                  </li>
                ))}
                {!issues.length && <li className="text-muted">None yet</li>}
              </ul>
              {canEdit && (
                <div className="mt-3 flex gap-2">
                  <Input value={issueTitle} onChange={(e) => setIssueTitle(e.target.value)} placeholder="New issue" className="h-9" />
                  <Button
                    size="sm"
                    disabled={!issueTitle.trim()}
                    onClick={() =>
                      void (async () => {
                        await api.createIssue(caseData.id, { title: issueTitle.trim() });
                        setIssueTitle("");
                        onRefresh();
                      })()
                    }
                  >
                    +
                  </Button>
                </div>
              )}
            </div>

            <div className="rounded-xl border border-border bg-surface p-5">
              <p className="text-[11px] font-medium uppercase tracking-[0.1em] text-muted">Run procedure</p>
              <ul className="mt-3 space-y-2">
                {procedures.map((pr) => (
                  <li key={pr.id}>
                    <button
                      type="button"
                      disabled={busy || !canEdit}
                      onClick={() =>
                        void runLive("playbook", async () => {
                          const res = await api.runProcedure(caseData.id, pr.id, caseData.summary || "");
                          const steps = Array.isArray(res.steps)
                            ? (res.steps as Array<{ id?: string; label?: string; status?: string; detail?: string }>)
                            : [];
                          setProcSteps(steps);
                          if (res.pack_type) setPackType(String(res.pack_type));
                          onRefresh();
                          return res;
                        })
                      }
                      className="w-full rounded-lg border border-border px-3 py-2.5 text-left text-sm hover:bg-surface-2 disabled:opacity-40"
                    >
                      <span className="font-medium">{pr.title}</span>
                      {pr.pack_type && (
                        <span className="mt-0.5 block text-xs text-muted">Pack: {pr.pack_type}</span>
                      )}
                    </button>
                  </li>
                ))}
                {!procedures.length && <li className="text-sm text-muted">No procedures loaded</li>}
              </ul>
              {procSteps.length > 0 && (
                <ol className="mt-4 space-y-2 border-t border-border pt-3">
                  {procSteps.map((s, i) => (
                    <li key={s.id || i} className="text-xs">
                      <span className="font-medium">{s.label}</span>
                      <span className="text-muted"> · {s.status}</span>
                      {s.detail && <p className="mt-0.5 text-muted">{s.detail}</p>}
                    </li>
                  ))}
                  <li>
                    <Button size="sm" variant="outline" className="mt-1" onClick={() => setTab("analysis")}>
                      Open analysis / pack
                    </Button>
                  </li>
                </ol>
              )}
              <p className="mt-6 text-[11px] font-medium uppercase tracking-[0.1em] text-muted">Playbooks</p>
              <ul className="mt-3 space-y-2">
                {playbooks.map((pb) => (
                  <li key={pb.id}>
                    <button
                      type="button"
                      disabled={busy || !canEdit}
                      onClick={() =>
                        void runLive("playbook", async () => {
                          const res = await api.runPlaybook(pb.id, caseData.id);
                          onRefresh();
                          return res;
                        })
                      }
                      className="w-full rounded-lg border border-border px-3 py-2.5 text-left text-sm hover:bg-surface-2 disabled:opacity-40"
                    >
                      <span className="font-medium">{pb.title}</span>
                      <span className="mt-0.5 block text-xs text-muted">{pb.summary}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-xl border border-border bg-surface p-5">
              <p className="text-[11px] font-medium uppercase tracking-[0.1em] text-muted">Strategy</p>
              <Textarea
                value={strategy}
                onChange={(e) => setStrategy(e.target.value)}
                rows={5}
                disabled={!canEdit}
                className="mt-3 text-sm"
              />
              {canEdit && (
                <Button
                  size="sm"
                  className="mt-3"
                  onClick={() =>
                    void (async () => {
                      await api.updateCaseStrategy(caseData.id, { strategy });
                      onRefresh();
                    })()
                  }
                >
                  Save
                </Button>
              )}
              <p className="mt-6 text-[11px] font-medium uppercase tracking-[0.1em] text-muted">Matter chats</p>
              <ul className="mt-2 space-y-1 text-sm">
                {chats.map((c) => (
                  <li key={c.id}>
                    <Link href={`/talk?c=${c.id}&case=${caseData.id}`} className="font-medium hover:text-accent">
                      {c.title}
                    </Link>
                  </li>
                ))}
                {!chats.length && <li className="text-muted">No Talk threads yet</li>}
              </ul>
              <p className="mt-6 text-[11px] font-medium uppercase tracking-[0.1em] text-muted">Exhibits</p>
              <ul className="mt-2 space-y-1 text-sm">
                {exhibits.slice(0, 10).map((x) => (
                  <li key={x.id}>
                    <span className="font-mono text-accent">{x.exhibit_no}</span> {x.label}
                  </li>
                ))}
                {!exhibits.length && <li className="text-muted">None yet</li>}
              </ul>
            </div>
          </div>
        )}
      </div>
      <div className={styles.assistantFrame} data-open={assistantOpen} inert={!assistantOpen} aria-hidden={!assistantOpen} onKeyDown={(event) => { if (event.key === "Escape") { event.stopPropagation(); closeAssistant(); } }}>
      <aside ref={assistantRef} id="matter-assistant" className={styles.assistant} aria-label={assistantView === "conversation" ? "Matter conversation" : "Research and drafting tools"}>
        <div className={styles.assistantHeader}>
          <div><h2>{assistantView === "conversation" ? "Conversation" : "Research & draft"}</h2><p>{caseData.title}</p></div>
          <button ref={assistantCloseRef} type="button" onClick={closeAssistant} aria-label="Close assistant"><X size={18} /></button>
        </div>
        {assistantView === "conversation" && <div className={styles.conversationToolbar}><span>Linked to this matter</span><button type="button" onClick={onTalk} disabled={talking}>{talking ? "Opening…" : "Open full conversation"}</button></div>}
        <div className={styles.assistantConversation} hidden={assistantView !== "conversation"}>
          <TalkExperience key={caseData.id} caseId={caseData.id} embedded onConversationCreated={() => { void api.caseConversations(caseData.id).then(setChats).catch(() => undefined); }} />
        </div>
        <div className={styles.assistantTools} hidden={assistantView !== "tools"}>
          <div className={styles.modeControls}>
            <button type="button" aria-pressed={mode === "assist"} onClick={() => setMode("assist")}>Research</button>
            <button type="button" aria-pressed={mode === "draft"} onClick={() => setMode("draft")}>Draft</button>
          </div>
              <form onSubmit={(e) => void onCommand(e)} className={styles.toolForm}>
                <label htmlFor="matter-tool-query" className="text-sm font-semibold">Instructions</label>
                <Textarea
                  id="matter-tool-query"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  rows={4}
                  className="mt-2"
                  placeholder="e.g. Map BNSS remedies after FIR refusal and draft next steps for this file."
                />
                {mode === "draft" && (
                  <Select aria-label="Draft template" value={templateId} onChange={(e) => setTemplateId(e.target.value)} className="mt-3 h-10 text-sm">
                    {templates.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title}
                      </option>
                    ))}
                  </Select>
                )}
                <Button type="submit" disabled={busy || !query.trim()} className="mt-4 h-10 w-full">
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                  {mode === "draft" ? "Draft with A.T.A." : "Ask A.T.A."}
                </Button>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    onClick={() =>
                      void runLive("diligence", () =>
                        api.diligenceAsk(caseData.id, query.trim() || "Summarize risks and missing evidence."),
                      )
                    }
                  >
                    Diligence
                  </Button>
                  {liveMarkdown && (
                    <Button type="button" variant="ghost" size="sm" onClick={() => setTab("analysis")}>
                      View analysis
                    </Button>
                  )}
                </div>
                {error && <p className="mt-3 text-xs text-danger">{error}</p>}
              </form>
        </div>
      </aside>
      </div>
      </div>
    </div>
  );
}
