import type {
  HearingBrief, HearingSummary, HearingSession, HearingReply, HearingDebrief,
  HearingFollowup, HearingFollowupScope, HearingFollowupPreview, HearingFollowupCreate,
  HearingSourceOrigin, HearingCandidate, HearingPreview, HearingReferenceCreate, HearingReference,
  ReviewGrid, ReviewCellSave, ReviewPreparationStatus, ReviewRunSummary, ReviewRun, ReviewRunCreate, ReviewRunDetail,
  ReviewGenerationStatus, ReviewDecision, ReviewDecisionSave,
  ReviewEvidence, ReviewEvidenceContent, ReviewEvidencePage, ReviewEvidenceCreate, ReviewEvidenceSave, ReviewEvidenceScan,
  ReviewExportScope, ReviewExportPreview,
  ReviewDeskSummary, ReviewDeskSession, ReviewDeskCreate, ReviewDeskSave, ReviewDeskSourceCandidate,
  ReviewDeskSourcePreview, ReviewDeskSourceAttach, ReviewDeskSource, ReviewDeskRevisionPage, ReviewDeskSourceSummary,
  StudioTemplate, StudioTemplateContent, StudioTemplateSummary, StudioTemplateCreate, StudioTemplateSave,
  StudioDraft, StudioDraftSummary, StudioDraftCreate, StudioDraftSave, StudioRevisionPage,
  StudioReviewRequest, StudioReview, StudioSuggestion,
  VaultCollection, VaultCollectionCreate, VaultMember, VaultDocument, VaultPage,
  VaultPublicationPreview, VaultPublicationCreate, VaultVersion, VaultVersionContent,
  VaultMemberCandidate, VaultSource,
  VaultSearchRequest, VaultSearchResults, VaultSearchStatus, VaultSearchSource,
  VaultAnswerRequest, VaultAnswer,
  CourtProfileContent, CourtProfile, CourtTracker, CourtObservationKind, CourtObservationContent, CourtObservationSummary, CourtObservation,
  ClientUpdateContent, ClientUpdateDraft, ClientUpdateSummary, ClientUpdateApproval, ClientUpdateApprovalSummary,
  TimeDraft, TimeDraftContent, TimeDraftCreate, TimeDraftPage, TimeSource, TimeSourceKind, TimeRecord, TimeHistoryPage,
  MatterTask, MatterTaskContent, MatterTaskPage, TaskAssignee, TaskFollowUp,
  DebriefReview, DebriefReviewSummary, DebriefReviewItem, DebriefApprovalHistory, DebriefPublication,
  DiaryContent,
  DiaryDraft,
  DiaryDraftContent,
  DiaryEntry,
  DiaryPage,
  Case,
  CaseDetail,
  CaseDocument,
  CaseFolder,
  Conversation,
  ConversationDetail,
  ConversationMode,
  DraftTemplate,
  Message,
  PlaybookSummary,
  TokenResponse,
  User,
} from "@ata/shared-types";

export type ApiClientOptions = {
  baseUrl: string;
  getAccessToken?: () => string | null;
  onUnauthorized?: () => void;
};

export class AtaApiClient {
  constructor(private opts: ApiClientOptions) {}

  private hearingPath(caseId: string) {
    return `/api/hearing-prep/matters/${encodeURIComponent(caseId)}/sessions`;
  }

  private hearingFollowupPath(caseId: string, id: string) {
    return `${this.hearingPath(caseId)}/${encodeURIComponent(id)}/followups`;
  }
  previewHearingFollowup(caseId: string, id: string, body: HearingFollowupScope) {
    return this.request<HearingFollowupPreview>(this.hearingFollowupPath(caseId, id) + "/preview",
      { method: "POST", body: JSON.stringify(body), cache: "no-store" });
  }
  createHearingFollowup(caseId: string, id: string, body: HearingFollowupCreate) {
    return this.request<HearingFollowup>(this.hearingFollowupPath(caseId, id),
      { method: "POST", body: JSON.stringify(body), cache: "no-store" });
  }
  currentHearingFollowup(caseId: string, id: string) {
    return this.request<{ version: number; followup: HearingFollowup | null }>(
      this.hearingFollowupPath(caseId, id) + "/current", { cache: "no-store" });
  }
  dismissHearingFollowup(caseId: string, id: string, jobId: string) {
    return this.request<{ dismissed: boolean }>(
      `${this.hearingFollowupPath(caseId, id)}/${encodeURIComponent(jobId)}/dismiss`, { method: "POST", cache: "no-store" });
  }

  searchHearingSources(caseId: string, id: string, origin: HearingSourceOrigin, query: string, offset: number) {
    return this.request<{ items: HearingCandidate[]; has_more: boolean }>(
      `${this.hearingPath(caseId)}/${encodeURIComponent(id)}/sources/search`,
      { method: "POST", body: JSON.stringify({ origin, query, offset }), cache: "no-store" });
  }
  previewHearingSource(caseId: string, id: string, origin: HearingSourceOrigin, sourceId: string) {
    return this.request<HearingPreview>(`${this.hearingPath(caseId)}/${encodeURIComponent(id)}/sources/preview`,
      { method: "POST", body: JSON.stringify({ origin, source_id: sourceId }), cache: "no-store" });
  }
  addHearingReference(caseId: string, id: string, body: HearingReferenceCreate) {
    return this.request<HearingReference>(`${this.hearingPath(caseId)}/${encodeURIComponent(id)}/references`,
      { method: "POST", body: JSON.stringify(body), cache: "no-store" });
  }

  hearingSessions(caseId: string, offset = 0) {
    return this.request<{ items: HearingSummary[]; has_more: boolean }>(`${this.hearingPath(caseId)}?offset=${offset}&limit=12`);
  }
  startHearing(caseId: string, body: HearingBrief & { id: string }) {
    return this.request<HearingSession>(this.hearingPath(caseId), { method: "POST", body: JSON.stringify(body) });
  }
  hearingSession(caseId: string, id: string) {
    return this.request<HearingSession>(`${this.hearingPath(caseId)}/${encodeURIComponent(id)}`);
  }
  hearingDebrief(caseId: string, id: string) {
    return this.request<HearingDebrief>(`${this.hearingPath(caseId)}/${encodeURIComponent(id)}/debrief`, { cache: "no-store" });
  }
  replyToHearing(caseId: string, id: string, body: HearingReply) {
    return this.request<HearingSession>(`${this.hearingPath(caseId)}/${encodeURIComponent(id)}/turns`, {
      method: "POST", body: JSON.stringify(body),
    });
  }

  reviewEvidence(caseId: string, id: string, options: { kind?: ReviewEvidenceContent["kind"]; state?: ReviewEvidenceContent["status"]; chronology?: boolean; offset?: number } = {}) {
    const query = new URLSearchParams({ offset: String(options.offset || 0), limit: "20" });
    if (options.kind) query.set("kind", options.kind);
    if (options.state) query.set("state", options.state);
    if (options.chronology) query.set("chronology", "true");
    return this.request<ReviewEvidencePage>(`/api/review-desk/matters/${encodeURIComponent(caseId)}/reviews/${encodeURIComponent(id)}/evidence?${query}`);
  }
  createReviewEvidence(caseId: string, id: string, body: ReviewEvidenceCreate) {
    return this.request<ReviewEvidence>(`/api/review-desk/matters/${encodeURIComponent(caseId)}/reviews/${encodeURIComponent(id)}/evidence`, { method: "POST", body: JSON.stringify(body) });
  }
  saveReviewEvidence(caseId: string, id: string, entryId: string, body: ReviewEvidenceSave) {
    return this.request<ReviewEvidence>(`/api/review-desk/matters/${encodeURIComponent(caseId)}/reviews/${encodeURIComponent(id)}/evidence/${encodeURIComponent(entryId)}`, { method: "PUT", body: JSON.stringify(body) });
  }
  reviewEvidenceEntry(caseId: string, id: string, entryId: string) {
    return this.request<ReviewEvidence>(`/api/review-desk/matters/${encodeURIComponent(caseId)}/reviews/${encodeURIComponent(id)}/evidence/${encodeURIComponent(entryId)}`);
  }
  reviewEvidenceHistory(caseId: string, id: string, entryId: string, offset = 0) {
    return this.request<{ items: ReviewEvidence[]; has_more: boolean }>(`/api/review-desk/matters/${encodeURIComponent(caseId)}/reviews/${encodeURIComponent(id)}/evidence/${encodeURIComponent(entryId)}/revisions?offset=${offset}&limit=10`);
  }
  scanReviewEvidence(caseId: string, id: string, body: { version: number; source_ids: string[] }) {
    return this.request<ReviewEvidenceScan>(`/api/review-desk/matters/${encodeURIComponent(caseId)}/reviews/${encodeURIComponent(id)}/evidence-checks`, { method: "POST", body: JSON.stringify(body) });
  }

  reviewDeskGenerationStatus() {
    return this.request<ReviewGenerationStatus>("/api/review-desk/generation/status");
  }
  saveReviewDecision(caseId: string, id: string, jobId: string, itemId: string, body: ReviewDecisionSave) {
    return this.request<ReviewDecision>(`/api/review-desk/matters/${encodeURIComponent(caseId)}/reviews/${encodeURIComponent(id)}/runs/${encodeURIComponent(jobId)}/items/${encodeURIComponent(itemId)}/decisions`, { method: "POST", body: JSON.stringify(body) });
  }
  reviewDecisionHistory(caseId: string, id: string, jobId: string, itemId: string, offset = 0) {
    return this.request<{ items: ReviewDecision[]; has_more: boolean }>(`/api/review-desk/matters/${encodeURIComponent(caseId)}/reviews/${encodeURIComponent(id)}/runs/${encodeURIComponent(jobId)}/items/${encodeURIComponent(itemId)}/decisions?offset=${offset}&limit=10`);
  }

  previewReviewExport(caseId: string, id: string, body: ReviewExportScope) {
    return this.request<ReviewExportPreview>(`/api/review-desk/matters/${encodeURIComponent(caseId)}/reviews/${encodeURIComponent(id)}/export-preview`, { method: "POST", body: JSON.stringify(body) });
  }
  reviewWorkingCopy(caseId: string, id: string, body: ReviewExportScope & { token: string; acknowledge_review: true }) {
    return this.downloadCopy(`/api/review-desk/matters/${encodeURIComponent(caseId)}/reviews/${encodeURIComponent(id)}/export`, body);
  }
  reviewDeskRuns(caseId: string, id: string, offset = 0) {
    return this.request<{ items: ReviewRunSummary[]; has_more: boolean }>(`/api/review-desk/matters/${encodeURIComponent(caseId)}/reviews/${encodeURIComponent(id)}/runs?offset=${offset}&limit=20`);
  }
  createReviewDeskRun(caseId: string, id: string, body: ReviewRunCreate) {
    return this.request<ReviewRun>(`/api/review-desk/matters/${encodeURIComponent(caseId)}/reviews/${encodeURIComponent(id)}/runs`, { method: "POST", body: JSON.stringify(body) });
  }
  reviewDeskRun(caseId: string, id: string, jobId: string, offset = 0) {
    return this.request<ReviewRunDetail>(`/api/review-desk/matters/${encodeURIComponent(caseId)}/reviews/${encodeURIComponent(id)}/runs/${encodeURIComponent(jobId)}?offset=${offset}&limit=10`);
  }
  cancelReviewDeskRun(caseId: string, id: string, jobId: string) {
    return this.request<ReviewRun>(`/api/review-desk/matters/${encodeURIComponent(caseId)}/reviews/${encodeURIComponent(id)}/runs/${encodeURIComponent(jobId)}/cancel`, { method: "POST" });
  }
  retryReviewDeskRun(caseId: string, id: string, jobId: string, body: { id: string; acknowledge_scope: boolean; acknowledge_provider?: boolean; provider_model?: string }) {
    return this.request<ReviewRun>(`/api/review-desk/matters/${encodeURIComponent(caseId)}/reviews/${encodeURIComponent(id)}/runs/${encodeURIComponent(jobId)}/retry`, { method: "POST", body: JSON.stringify(body) });
  }

  reviewDeskGrid(caseId: string, id: string, revision: number, offset = 0) {
    return this.request<ReviewGrid>(`/api/review-desk/matters/${encodeURIComponent(caseId)}/reviews/${encodeURIComponent(id)}/grid?revision=${revision}&offset=${offset}&limit=5`);
  }
  saveReviewDeskCell(caseId: string, id: string, sourceId: string, questionId: string, body: ReviewCellSave) {
    return this.request<ReviewDeskSession>(`/api/review-desk/matters/${encodeURIComponent(caseId)}/reviews/${encodeURIComponent(id)}/cells/${encodeURIComponent(sourceId)}/${encodeURIComponent(questionId)}`, { method: "PUT", body: JSON.stringify(body) });
  }
  reviewDeskPreparationStatus() { return this.request<ReviewPreparationStatus>("/api/review-desk/preparation/status"); }
  uploadReviewDeskDocument(caseId: string, body: FormData) {
    return this.request<{ id: string; filename: string; notice: string }>(`/api/review-desk/matters/${encodeURIComponent(caseId)}/uploads`, { method: "POST", body });
  }

  reviewDeskSessions(caseId: string, offset = 0, limit = 30, includeArchived = false) {
    return this.request<{ items: ReviewDeskSummary[]; total: number }>(
      `/api/review-desk/matters/${encodeURIComponent(caseId)}/reviews?offset=${offset}&limit=${limit}&include_archived=${includeArchived}`);
  }
  reviewDeskSession(caseId: string, id: string) {
    return this.request<ReviewDeskSession>(`/api/review-desk/matters/${encodeURIComponent(caseId)}/reviews/${encodeURIComponent(id)}`);
  }
  createReviewDeskSession(caseId: string, body: ReviewDeskCreate) {
    return this.request<ReviewDeskSession>(`/api/review-desk/matters/${encodeURIComponent(caseId)}/reviews`, {
      method: "POST", body: JSON.stringify(body),
    });
  }
  saveReviewDeskSession(caseId: string, id: string, body: ReviewDeskSave) {
    return this.request<ReviewDeskSession>(`/api/review-desk/matters/${encodeURIComponent(caseId)}/reviews/${encodeURIComponent(id)}`, {
      method: "PUT", body: JSON.stringify(body),
    });
  }
  reviewDeskRevisions(caseId: string, id: string, offset = 0, limit = 30) {
    return this.request<ReviewDeskRevisionPage>(
      `/api/review-desk/matters/${encodeURIComponent(caseId)}/reviews/${encodeURIComponent(id)}/revisions?offset=${offset}&limit=${limit}`);
  }
  reviewDeskRevision(caseId: string, id: string, number: number) {
    return this.request<ReviewDeskSession>(
      `/api/review-desk/matters/${encodeURIComponent(caseId)}/reviews/${encodeURIComponent(id)}/revisions/${number}`);
  }
  reviewDeskSourceCandidates(caseId: string, offset = 0, limit = 30) {
    return this.request<{ items: ReviewDeskSourceCandidate[]; has_more: boolean }>(
      `/api/review-desk/matters/${encodeURIComponent(caseId)}/sources?offset=${offset}&limit=${limit}`);
  }
  previewReviewDeskSource(caseId: string, sourceId: string) {
    return this.request<ReviewDeskSourcePreview>(
      `/api/review-desk/matters/${encodeURIComponent(caseId)}/sources/${encodeURIComponent(sourceId)}/preview`, { method: "POST" });
  }
  attachReviewDeskSource(caseId: string, id: string, body: ReviewDeskSourceAttach) {
    return this.request<ReviewDeskSession>(`/api/review-desk/matters/${encodeURIComponent(caseId)}/reviews/${encodeURIComponent(id)}/sources`, {
      method: "POST", body: JSON.stringify(body),
    });
  }
  reviewDeskSource(caseId: string, id: string, sourceId: string) {
    return this.request<ReviewDeskSource>(
      `/api/review-desk/matters/${encodeURIComponent(caseId)}/reviews/${encodeURIComponent(id)}/sources/${encodeURIComponent(sourceId)}`);
  }
  reviewDeskSources(caseId: string, id: string, offset = 0, limit = 20) {
    return this.request<{ items: ReviewDeskSourceSummary[]; has_more: boolean }>(
      `/api/review-desk/matters/${encodeURIComponent(caseId)}/reviews/${encodeURIComponent(id)}/sources?offset=${offset}&limit=${limit}`);
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const headers = new Headers(init.headers);
    const isForm = typeof FormData !== "undefined" && init.body instanceof FormData;
    if (!headers.has("Content-Type") && init.body && !isForm) {
      headers.set("Content-Type", "application/json");
    }
    const token = this.opts.getAccessToken?.();
    if (token) headers.set("Authorization", `Bearer ${token}`);

    const res = await fetch(`${this.opts.baseUrl}${path}`, { ...init, headers });
    if (res.status === 401) this.opts.onUnauthorized?.();
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: res.statusText }));
      const detail = err.detail;
      throw new Error(typeof detail === "string" ? detail : detail ? JSON.stringify(detail) : "Request failed");
    }
    if (res.status === 204) return undefined as T;
    return res.json() as Promise<T>;
  }

  health() {
    return this.request<{ status: string; llm_provider_configured: boolean }>("/health");
  }

  studioTemplates(offset = 0, limit = 30, includeArchived = false) {
    return this.request<{ items: StudioTemplateSummary[]; total: number; can_manage: boolean }>(`/api/studio/templates?offset=${offset}&limit=${limit}&include_archived=${includeArchived}`);
  }
  studioTemplate(id: string) { return this.request<StudioTemplate>(`/api/studio/templates/${encodeURIComponent(id)}`); }
  createStudioTemplate(body: StudioTemplateCreate) {
    return this.request<StudioTemplate>("/api/studio/templates", { method: "POST", body: JSON.stringify(body) });
  }
  saveStudioTemplate(id: string, body: StudioTemplateSave) {
    return this.request<StudioTemplate>(`/api/studio/templates/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(body) });
  }
  publishStudioTemplate(id: string, body: { version: number; revision: number; acknowledge_organization_sharing: boolean }) {
    return this.request<StudioTemplate>(`/api/studio/templates/${encodeURIComponent(id)}/publish`, { method: "POST", body: JSON.stringify(body) });
  }
  archiveStudioTemplate(id: string, body: { version: number; archived: boolean }) {
    return this.request<StudioTemplate>(`/api/studio/templates/${encodeURIComponent(id)}/archive`, { method: "POST", body: JSON.stringify(body) });
  }
  studioTemplateRevisions(id: string, offset = 0, limit = 30) {
    return this.request<StudioRevisionPage>(`/api/studio/templates/${encodeURIComponent(id)}/revisions?offset=${offset}&limit=${limit}`);
  }
  studioTemplateRevision(id: string, number: number) {
    return this.request<{ revision: number; created_at: string; content: StudioTemplateContent }>(`/api/studio/templates/${encodeURIComponent(id)}/revisions/${number}`);
  }
  studioDrafts(caseId: string, offset = 0, limit = 30, includeArchived = false) {
    return this.request<{ items: StudioDraftSummary[]; total: number }>(`/api/studio/matters/${encodeURIComponent(caseId)}/drafts?offset=${offset}&limit=${limit}&include_archived=${includeArchived}`);
  }
  studioDraft(caseId: string, id: string) {
    return this.request<StudioDraft>(`/api/studio/matters/${encodeURIComponent(caseId)}/drafts/${encodeURIComponent(id)}`);
  }
  createStudioDraft(caseId: string, body: StudioDraftCreate) {
    return this.request<StudioDraft>(`/api/studio/matters/${encodeURIComponent(caseId)}/drafts`, { method: "POST", body: JSON.stringify(body) });
  }
  saveStudioDraft(caseId: string, id: string, body: StudioDraftSave) {
    return this.request<StudioDraft>(`/api/studio/matters/${encodeURIComponent(caseId)}/drafts/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(body) });
  }
  studioDraftRevisions(caseId: string, id: string, offset = 0, limit = 30) {
    return this.request<StudioRevisionPage>(`/api/studio/matters/${encodeURIComponent(caseId)}/drafts/${encodeURIComponent(id)}/revisions?offset=${offset}&limit=${limit}`);
  }
  studioDraftRevision(caseId: string, id: string, number: number) {
    return this.request<StudioDraft>(`/api/studio/matters/${encodeURIComponent(caseId)}/drafts/${encodeURIComponent(id)}/revisions/${number}`);
  }

  async studioWorkingCopy(caseId: string, id: string, body: { version: number; format: "docx" | "markdown"; acknowledge_review: boolean }) {
    return this.downloadCopy(`/api/studio/matters/${encodeURIComponent(caseId)}/drafts/${encodeURIComponent(id)}/working-copy`, body);
  }

  private async downloadCopy(path: string, body: unknown) {
    const headers = new Headers({ "Content-Type": "application/json" });
    const token = this.opts.getAccessToken?.();
    if (token) headers.set("Authorization", `Bearer ${token}`);
    const res = await fetch(`${this.opts.baseUrl}${path}`, { method: "POST", headers, body: JSON.stringify(body), cache: "no-store" });
    if (res.status === 401) this.opts.onUnauthorized?.();
    if (!res.ok) {
      const error = await res.json().catch(() => ({ detail: "Working copy could not be downloaded" }));
      throw new Error(typeof error.detail === "string" ? error.detail : JSON.stringify(error.detail));
    }
    return res.blob();
  }

  vaultCollections(offset = 0, limit = 50, includeArchived = false) {
    return this.request<VaultPage<VaultCollection>>(`/api/vault/collections?offset=${offset}&limit=${limit}&include_archived=${includeArchived}`);
  }

  studioAssistanceStatus() {
    return this.request<{ generation_available: boolean; local_review_available: boolean }>("/api/studio/assistance/status", { cache: "no-store" });
  }
  reviewStudioDraft(caseId: string, id: string, body: StudioReviewRequest) {
    return this.request<StudioReview>(`/api/studio/matters/${encodeURIComponent(caseId)}/drafts/${encodeURIComponent(id)}/review`, { method: "POST", body: JSON.stringify(body), cache: "no-store" });
  }
  suggestStudioDraft(caseId: string, id: string, body: StudioReviewRequest & { acknowledge_provider: boolean }) {
    return this.request<StudioSuggestion>(`/api/studio/matters/${encodeURIComponent(caseId)}/drafts/${encodeURIComponent(id)}/suggest`, { method: "POST", body: JSON.stringify(body), cache: "no-store" });
  }
  vaultSearchStatus() { return this.request<VaultSearchStatus>("/api/vault/search/status"); }

  answerVault(body: VaultAnswerRequest, signal?: AbortSignal) {
    return this.request<VaultAnswer>("/api/vault/answers", { method: "POST", body: JSON.stringify(body), signal });
  }

  searchVault(body: VaultSearchRequest, signal?: AbortSignal) {
    return this.request<VaultSearchResults>("/api/vault/search", { method: "POST", body: JSON.stringify(body), signal });
  }

  vaultSearchSource(versionId: string, start: number, end: number, signal?: AbortSignal) {
    return this.request<VaultSearchSource & { before: string; after: string }>(`/api/vault/search/sources/${encodeURIComponent(versionId)}?start=${start}&end=${end}`, { signal });
  }

  createVaultCollection(body: VaultCollectionCreate) {
    return this.request<VaultCollection>("/api/vault/collections", { method: "POST", body: JSON.stringify(body) });
  }

  vaultCollection(id: string) {
    return this.request<VaultCollection>(`/api/vault/collections/${encodeURIComponent(id)}`);
  }

  updateVaultCollection(id: string, body: { version: number; name: string; description: string }) {
    return this.request<VaultCollection>(`/api/vault/collections/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(body) });
  }

  archiveVaultCollection(id: string, version: number, archived: boolean) {
    return this.request<VaultCollection>(`/api/vault/collections/${encodeURIComponent(id)}/archive`, { method: "POST", body: JSON.stringify({ version, archived }) });
  }

  transferVaultCollection(id: string, version: number, userId: string) {
    return this.request<{ id: string; owner_id: string; version: number }>(`/api/vault/collections/${encodeURIComponent(id)}/owner`, { method: "POST", body: JSON.stringify({ version, user_id: userId }) });
  }

  vaultMembers(id: string) {
    return this.request<VaultMember[]>(`/api/vault/collections/${encodeURIComponent(id)}/members`);
  }

  lookupVaultMember(id: string, email: string) {
    return this.request<VaultMemberCandidate>(`/api/vault/collections/${encodeURIComponent(id)}/member-lookup`, { method: "POST", body: JSON.stringify({ email }) });
  }

  vaultSources(id: string, offset = 0) {
    return this.request<VaultPage<VaultSource> & { max_upload_mb: number }>(`/api/vault/collections/${encodeURIComponent(id)}/sources?offset=${offset}&limit=25`);
  }

  // Uses the existing private upload/extraction pipeline. Publishing is a separate request.
  uploadVaultSource(file: File, onProgress: (percent: number) => void, signal?: AbortSignal) {
    return new Promise<{ id: string; filename: string }>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", `${this.opts.baseUrl}/api/research/upload`);
      const token = this.opts.getAccessToken?.();
      if (token) xhr.setRequestHeader("Authorization", `Bearer ${token}`);
      const abort = () => xhr.abort();
      const cleanup = () => signal?.removeEventListener("abort", abort);
      xhr.upload.onprogress = (event) => { if (event.lengthComputable) onProgress(Math.round(event.loaded / event.total * 100)); };
      xhr.onload = () => {
        cleanup();
        if (xhr.status === 401) this.opts.onUnauthorized?.();
        let data: { id?: string; filename?: string; detail?: unknown };
        try { data = JSON.parse(xhr.responseText); } catch { reject(new Error("Upload response unavailable. Refresh saved sources before retrying.")); return; }
        if (xhr.status < 200 || xhr.status >= 300 || !data.id || !data.filename) {
          reject(new Error(typeof data.detail === "string" ? data.detail : "Upload failed. Refresh saved sources before retrying."));
        } else resolve({ id: data.id, filename: data.filename });
      };
      xhr.onerror = () => { cleanup(); reject(new Error("Connection lost. Refresh saved sources before uploading again; the upload may have completed.")); };
      xhr.onabort = () => { cleanup(); reject(new Error("Upload interrupted. Refresh saved sources before uploading again.")); };
      if (signal?.aborted) { reject(new Error("Upload cancelled")); return; }
      signal?.addEventListener("abort", abort, { once: true });
      const form = new FormData();
      form.append("file", file);
      xhr.send(form);
    });
  }

  grantVaultMember(id: string, memberId: string, version: number, role: "viewer" | "editor") {
    return this.request<VaultCollection>(`/api/vault/collections/${encodeURIComponent(id)}/members/${encodeURIComponent(memberId)}`, { method: "PUT", body: JSON.stringify({ version, role }) });
  }

  revokeVaultMember(id: string, memberId: string, version: number) {
    return this.request<VaultCollection>(`/api/vault/collections/${encodeURIComponent(id)}/members/${encodeURIComponent(memberId)}?version=${version}`, { method: "DELETE" });
  }

  vaultPublicationPreview(collectionId: string, sourceId: string) {
    return this.request<VaultPublicationPreview>(`/api/vault/collections/${encodeURIComponent(collectionId)}/sources/${encodeURIComponent(sourceId)}/publication-preview`);
  }

  publishVaultDocument(collectionId: string, body: VaultPublicationCreate) {
    return this.request<{ document: VaultDocument; publication: VaultVersion }>(`/api/vault/collections/${encodeURIComponent(collectionId)}/publications`, { method: "POST", body: JSON.stringify(body) });
  }

  vaultDocuments(collectionId: string, offset = 0, limit = 50) {
    return this.request<VaultPage<VaultDocument>>(`/api/vault/collections/${encodeURIComponent(collectionId)}/documents?offset=${offset}&limit=${limit}`);
  }

  vaultDocument(collectionId: string, documentId: string) {
    return this.request<{ document: VaultDocument; publication: VaultVersionContent }>(`/api/vault/collections/${encodeURIComponent(collectionId)}/documents/${encodeURIComponent(documentId)}`);
  }

  vaultVersions(collectionId: string, documentId: string, offset = 0, limit = 50) {
    return this.request<VaultPage<VaultVersion>>(`/api/vault/collections/${encodeURIComponent(collectionId)}/documents/${encodeURIComponent(documentId)}/versions?offset=${offset}&limit=${limit}`);
  }

  vaultVersion(collectionId: string, documentId: string, number: number) {
    return this.request<VaultVersionContent>(`/api/vault/collections/${encodeURIComponent(collectionId)}/documents/${encodeURIComponent(documentId)}/versions/${number}`);
  }

  withdrawVaultDocument(collectionId: string, documentId: string, version: number, reason: string) {
    return this.request<{ id: string; status: "withdrawn"; version: number }>(`/api/vault/collections/${encodeURIComponent(collectionId)}/documents/${encodeURIComponent(documentId)}/withdraw`, { method: "POST", body: JSON.stringify({ version, reason }) });
  }

  languages() {
    return this.request<Array<{ code: string; name: string; native: string }>>("/languages");
  }

  register(body: {
    email: string;
    password: string;
    full_name: string;
    preferred_language?: string;
    privacy_notice_accepted?: boolean;
    organization_name: string;
  }) {
    return this.request<{ message: string }>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify(body),
    });
  }

  login(body: { email: string; password: string }) {
    return this.request<TokenResponse>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify(body),
    });
  }

  me() {
    return this.request<User>("/api/auth/me");
  }

  verifyEmail(token: string) {
    return this.request<{ message: string }>("/api/auth/verify-email", { method: "POST", body: JSON.stringify({ token }) });
  }

  resendVerification(email: string) {
    return this.request<{ message: string }>("/api/auth/resend-verification", { method: "POST", body: JSON.stringify({ email }) });
  }

  organization() {
    return this.request<{ id: string; name: string; role: User["organization_role"] }>("/api/organization");
  }

  renameOrganization(name: string) {
    return this.request("/api/organization", { method: "PATCH", body: JSON.stringify({ name }) });
  }

  organizationMembers() { return this.request<User[]>("/api/organization/members"); }

  updateMember(id: string, role: User["organization_role"], is_active: boolean) {
    return this.request<User>(`/api/organization/members/${id}`, { method: "PATCH", body: JSON.stringify({ role, is_active }) });
  }

  inviteMember(email: string, role: User["organization_role"]) {
    return this.request<{ message: string }>("/api/organization/invitations", { method: "POST", body: JSON.stringify({ email, role }) });
  }

  organizationInvitations() {
    return this.request<Array<{ id: string; email: string; role: User["organization_role"]; expires_at: string }>>("/api/organization/invitations");
  }

  revokeInvitation(id: string) { return this.request<void>(`/api/organization/invitations/${id}`, { method: "DELETE" }); }

  acceptInvitation(body: { token: string; full_name: string; password: string; privacy_notice_accepted: boolean }) {
    return this.request<{ message: string }>("/api/organization/accept-invitation", { method: "POST", body: JSON.stringify(body) });
  }

  updateMe(body: Partial<User> & {
    preferred_language?: string;
    onboarding_completed?: boolean;
    voice_consent?: boolean;
    training_consent?: boolean;
  }) {
    return this.request<User>("/api/auth/me", { method: "PATCH", body: JSON.stringify(body) });
  }

  listConversations(mode?: ConversationMode) {
    const q = mode ? `?mode=${mode}` : "";
    return this.request<{ items: Conversation[]; total: number }>(`/api/conversations${q}`);
  }

  createConversation(mode: ConversationMode, language?: string, title?: string, caseId?: string) {
    return this.request<Conversation>("/api/conversations", {
      method: "POST",
      body: JSON.stringify({ mode, language, title, case_id: caseId }),
    });
  }

  listCases() {
    return this.request<Case[]>("/api/cases");
  }

  createCase(body: { title: string; jurisdiction?: string; summary?: string }) {
    return this.request<Case>("/api/cases", {
      method: "POST",
      body: JSON.stringify(body),
    });
  }

  getCase(id: string) {
    return this.request<CaseDetail>(`/api/cases/${id}`);
  }

  listDiary(caseId: string, offset = 0) {
    return this.request<DiaryPage>(`/api/cases/${caseId}/diary?offset=${offset}&limit=30`);
  }

  matterTasks(caseId: string, status = "active", mine = false, offset = 0) {
    return this.request<MatterTaskPage>(`/api/cases/${caseId}/tasks?status=${encodeURIComponent(status)}&mine=${mine}&offset=${offset}&limit=30`);
  }

  taskAssignees(caseId: string) { return this.request<TaskAssignee[]>(`/api/cases/${caseId}/tasks/assignees`); }

  timeDrafts(caseId: string, offset = 0) {
    return this.request<TimeDraftPage>(`/api/cases/${caseId}/time-drafts?offset=${offset}&limit=20`);
  }

  courtTracker(caseId: string) { return this.request<CourtTracker>(`/api/cases/${caseId}/court-tracking`); }
  saveCourtProfile(caseId: string, version: number, content: CourtProfileContent) {
    return this.request<CourtProfile>(`/api/cases/${caseId}/court-tracking/profile`, { method: "PUT", body: JSON.stringify({ ...content, version }) });
  }
  courtObservations(caseId: string, kind: CourtObservationKind | "", offset = 0) {
    return this.request<{ items: CourtObservationSummary[]; total: number }>(`/api/cases/${caseId}/court-tracking/observations?offset=${offset}&limit=20${kind ? `&kind=${kind}` : ""}`);
  }
  courtObservation(caseId: string, id: string) { return this.request<CourtObservation>(`/api/cases/${caseId}/court-tracking/observations/${id}`); }
  recordCourtObservation(caseId: string, id: string, profileVersion: number, content: CourtObservationContent) {
    return this.request<CourtObservation>(`/api/cases/${caseId}/court-tracking/observations`, { method: "POST",
      body: JSON.stringify({ ...content, observation_id: id, profile_version: profileVersion, acknowledged: true }) });
  }
  withdrawCourtObservation(caseId: string, id: string, version: number, reason: string) {
    return this.request<CourtObservation>(`/api/cases/${caseId}/court-tracking/observations/${id}/withdraw`, { method: "POST", body: JSON.stringify({ version, reason }) });
  }

  clientUpdateDrafts(caseId: string, offset = 0) {
    return this.request<{ items: ClientUpdateSummary[]; total: number }>(`/api/cases/${caseId}/client-updates/drafts?offset=${offset}&limit=20`);
  }
  clientUpdateSources(caseId: string, offset = 0) {
    return this.request<{ items: TimeSource[]; total: number }>(`/api/cases/${caseId}/client-updates/sources?offset=${offset}&limit=10`);
  }
  createClientUpdate(caseId: string, draftId: string, source?: { id: string; version: number }) {
    return this.request<ClientUpdateDraft>(`/api/cases/${caseId}/client-updates/drafts`, { method: "POST",
      body: JSON.stringify({ draft_id: draftId, ...(source ? { source_id: source.id, source_version: source.version } : {}) }) });
  }
  clientUpdateDraft(caseId: string, id: string) { return this.request<ClientUpdateDraft>(`/api/cases/${caseId}/client-updates/drafts/${id}`); }
  saveClientUpdate(caseId: string, id: string, version: number, content: ClientUpdateContent) {
    return this.request<ClientUpdateDraft>(`/api/cases/${caseId}/client-updates/drafts/${id}`, { method: "PUT", body: JSON.stringify({ ...content, version }) });
  }
  discardClientUpdate(caseId: string, id: string, version: number) {
    return this.request<{ id: string; status: "discarded" }>(`/api/cases/${caseId}/client-updates/drafts/${id}/discard`, { method: "POST", body: JSON.stringify({ version }) });
  }
  generateClientUpdate(caseId: string, id: string, version: number, sourceToken: string, requestId: string) {
    return this.request<ClientUpdateDraft>(`/api/cases/${caseId}/client-updates/drafts/${id}/generate`, { method: "POST",
      signal: AbortSignal.timeout(75000), body: JSON.stringify({ version, source_token: sourceToken, request_id: requestId }) });
  }
  resolveClientUpdateSuggestion(caseId: string, id: string, version: number, choice: "apply" | "dismiss") {
    return this.request<ClientUpdateDraft>(`/api/cases/${caseId}/client-updates/drafts/${id}/suggestion`, { method: "POST", body: JSON.stringify({ version, choice }) });
  }
  approveClientUpdate(caseId: string, id: string, version: number, sourceToken: string | null) {
    return this.request<ClientUpdateApproval>(`/api/cases/${caseId}/client-updates/drafts/${id}/approve`, { method: "POST",
      body: JSON.stringify({ version, source_token: sourceToken, acknowledged: true }) });
  }
  clientUpdateHistory(caseId: string, offset = 0) {
    return this.request<{ items: ClientUpdateApprovalSummary[]; total: number }>(`/api/cases/${caseId}/client-updates/history?offset=${offset}&limit=20`);
  }
  clientUpdateApproval(caseId: string, id: string) { return this.request<ClientUpdateApproval>(`/api/cases/${caseId}/client-updates/history/${id}`); }
  withdrawClientUpdate(caseId: string, id: string, version: number, reason: string) {
    return this.request<ClientUpdateApproval>(`/api/cases/${caseId}/client-updates/history/${id}/withdraw`, { method: "POST", body: JSON.stringify({ version, reason }) });
  }

  timeHistory(caseId: string, offset = 0) {
    return this.request<TimeHistoryPage>(`/api/cases/${caseId}/time-records?offset=${offset}&limit=20`);
  }

  timeRecord(caseId: string, id: string) { return this.request<TimeRecord>(`/api/cases/${caseId}/time-records/${id}`); }

  approveTime(caseId: string, id: string, version: number, sourceToken: string | null) {
    return this.request<TimeRecord>(`/api/cases/${caseId}/time-records/${id}/approve`, {
      method: "POST", body: JSON.stringify({ version, source_token: sourceToken, acknowledged: true }),
    });
  }

  correctTime(caseId: string, id: string, version: number, reason: string, draftId: string) {
    return this.request<TimeDraft>(`/api/cases/${caseId}/time-records/${id}/correction`, {
      method: "POST", body: JSON.stringify({ version, reason, draft_id: draftId }),
    });
  }

  voidTime(caseId: string, id: string, version: number, reason: string) {
    return this.request<TimeRecord>(`/api/cases/${caseId}/time-records/${id}/void`, {
      method: "POST", body: JSON.stringify({ version, reason }),
    });
  }

  timeSources(caseId: string, kind: TimeSourceKind, offset = 0) {
    return this.request<{ items: TimeSource[]; total: number }>(`/api/cases/${caseId}/time-drafts/sources?kind=${kind}&offset=${offset}&limit=10`);
  }

  timeDraft(caseId: string, draftId: string) { return this.request<TimeDraft>(`/api/cases/${caseId}/time-drafts/${draftId}`); }

  createTimeDraft(caseId: string, body: TimeDraftCreate) {
    return this.request<TimeDraft>(`/api/cases/${caseId}/time-drafts`, { method: "POST", body: JSON.stringify(body) });
  }

  saveTimeDraft(caseId: string, draftId: string, version: number, content: TimeDraftContent) {
    return this.request<TimeDraft>(`/api/cases/${caseId}/time-drafts/${draftId}`, { method: "PUT", body: JSON.stringify({ ...content, version }) });
  }

  discardTimeDraft(caseId: string, draftId: string, version: number) {
    return this.request<{ id: string; status: "discarded"; version: number }>(`/api/cases/${caseId}/time-drafts/${draftId}/discard`, {
      method: "POST", body: JSON.stringify({ version }),
    });
  }

  taskFollowUps(caseId: string, offset = 0) {
    return this.request<{ items: Array<TaskFollowUp & { task_id: string | null }>; review_total: number }>(`/api/cases/${caseId}/tasks/follow-ups?offset=${offset}&limit=10`);
  }

  matterTask(caseId: string, taskId: string) { return this.request<MatterTask>(`/api/cases/${caseId}/tasks/${taskId}`); }

  createMatterTask(caseId: string, body: MatterTaskContent & { task_id: string; source_review_id?: string; source_item_id?: string }) {
    return this.request<MatterTask>(`/api/cases/${caseId}/tasks`, { method: "POST", body: JSON.stringify(body) });
  }

  updateMatterTask(caseId: string, taskId: string, body: MatterTaskContent & { version: number }) {
    return this.request<MatterTask>(`/api/cases/${caseId}/tasks/${taskId}`, { method: "PATCH", body: JSON.stringify(body) });
  }

  getDiaryDraft(caseId: string) {
    return this.request<DiaryDraft>(`/api/cases/${caseId}/diary-draft`);
  }

  saveDiaryDraft(caseId: string, draft: DiaryDraftContent, version: number) {
    return this.request<DiaryDraft>(`/api/cases/${caseId}/diary-draft`, { method: "PUT", body: JSON.stringify({ draft, version }) });
  }

  clearDiaryDraft(caseId: string, version: number) {
    return this.request<DiaryDraft>(`/api/cases/${caseId}/diary-draft?version=${version}`, { method: "DELETE" });
  }

  previewDiaryDebrief(caseId: string, entryId: string, version: number, signal?: AbortSignal) {
    return this.request<DebriefReview>(`/api/cases/${caseId}/diary/${entryId}/debrief`, {
      method: "POST", body: JSON.stringify({ version }), signal,
    });
  }

  getDiaryEntry(caseId: string, entryId: string) {
    return this.request<DiaryEntry>(`/api/cases/${caseId}/diary/${entryId}`);
  }

  diaryReviews(caseId: string, entryId: string, offset = 0) {
    return this.request<{ items: DebriefReviewSummary[]; total: number }>(`/api/cases/${caseId}/diary/${entryId}/debrief?offset=${offset}&limit=20`);
  }

  diaryReview(caseId: string, entryId: string, reviewId: string) {
    return this.request<DebriefReview>(`/api/cases/${caseId}/diary/${entryId}/debrief/${reviewId}`);
  }

  saveDiaryReview(caseId: string, entryId: string, reviewId: string, version: number, items: DebriefReviewItem[]) {
    return this.request<DebriefReview>(`/api/cases/${caseId}/diary/${entryId}/debrief/${reviewId}`, {
      method: "PUT", body: JSON.stringify({ version, items }),
    });
  }

  discardDiaryReview(caseId: string, entryId: string, reviewId: string, version: number) {
    return this.request<DebriefReview>(`/api/cases/${caseId}/diary/${entryId}/debrief/${reviewId}/discard`, {
      method: "POST", body: JSON.stringify({ version }),
    });
  }

  approveDiaryReview(caseId: string, entryId: string, reviewId: string, version: number) {
    return this.request<DebriefPublication>(`/api/cases/${caseId}/diary/${entryId}/debrief/${reviewId}/approve`, {
      method: "POST", body: JSON.stringify({ version, acknowledged: true }),
    });
  }

  diaryApprovalHistory(caseId: string, entryId: string, offset = 0) {
    return this.request<{ items: DebriefApprovalHistory[]; total: number }>(`/api/cases/${caseId}/diary/${entryId}/debrief/history?offset=${offset}&limit=10`);
  }

  createDiaryEntry(caseId: string, body: DiaryContent & { entry_id: string }) {
    return this.request<DiaryEntry>(`/api/cases/${caseId}/diary`, { method: "POST", body: JSON.stringify(body) });
  }

  updateDiaryEntry(caseId: string, entryId: string, body: DiaryContent & { version: number }) {
    return this.request<DiaryEntry>(`/api/cases/${caseId}/diary/${entryId}`, { method: "PATCH", body: JSON.stringify(body) });
  }

  updateCase(id: string, body: Partial<{ title: string; jurisdiction: string; summary: string; status: string }>) {
    return this.request<Case>(`/api/cases/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    });
  }

  deleteCase(id: string) {
    return this.request<void>(`/api/cases/${id}`, { method: "DELETE" });
  }

  uploadCaseDocument(
    caseId: string,
    file: File | Blob,
    docKind = "evidence",
    filename?: string,
    opts?: { folderId?: string; replaceDocumentId?: string },
  ) {
    const form = new FormData();
    form.append("file", file, filename || (file instanceof File ? file.name : "upload"));
    form.append("doc_kind", docKind);
    if (opts?.folderId) form.append("folder_id", opts.folderId);
    if (opts?.replaceDocumentId) form.append("replace_document_id", opts.replaceDocumentId);
    return this.request<CaseDocument>(`/api/cases/${caseId}/documents`, {
      method: "POST",
      body: form,
    });
  }

  createCaseFolder(caseId: string, name: string, parentId?: string) {
    return this.request<CaseFolder>(`/api/cases/${caseId}/folders`, {
      method: "POST",
      body: JSON.stringify({ name, parent_id: parentId }),
    });
  }

  deepResearch(query: string, jurisdiction?: string) {
    return this.request<Record<string, unknown>>("/api/intelligence/research", {
      method: "POST",
      body: JSON.stringify({ query, jurisdiction, include_web: true }),
    });
  }

  findPrecedents(facts: string, issue?: string, jurisdiction?: string) {
    return this.request<Record<string, unknown>>("/api/intelligence/precedents", {
      method: "POST",
      body: JSON.stringify({ facts, issue, jurisdiction }),
    });
  }

  treatmentCheck(citation: string, proposition?: string) {
    return this.request<Record<string, unknown>>("/api/intelligence/treatment", {
      method: "POST",
      body: JSON.stringify({ citation, proposition }),
    });
  }

  listPlaybooks() {
    return this.request<PlaybookSummary[]>("/api/intelligence/playbooks");
  }

  getPlaybook(id: string) {
    return this.request<Record<string, unknown>>(`/api/intelligence/playbooks/${id}`);
  }

  listDraftTemplates() {
    return this.request<DraftTemplate[]>("/api/intelligence/draft-templates");
  }

  draftDocument(body: {
    template_id: string;
    facts: string;
    jurisdiction?: string;
    parties?: Record<string, string>;
    language?: string;
    extra_instructions?: string;
    case_id?: string;
  }) {
    return this.request<Record<string, unknown>>("/api/intelligence/draft", {
      method: "POST",
      body: JSON.stringify(body),
    });
  }

  contractReview(body: { text?: string; document_id?: string; case_id?: string; focus?: string }) {
    return this.request<Record<string, unknown>>("/api/intelligence/contract-review", {
      method: "POST",
      body: JSON.stringify(body),
    });
  }

  extractClauses(body: { text?: string; document_id?: string; case_id?: string }) {
    return this.request<Record<string, unknown>>("/api/intelligence/clauses/extract", {
      method: "POST",
      body: JSON.stringify(body),
    });
  }

  compareDocuments(documentIdA: string, documentIdB: string, caseId?: string) {
    return this.request<Record<string, unknown>>("/api/intelligence/clauses/compare", {
      method: "POST",
      body: JSON.stringify({ document_id_a: documentIdA, document_id_b: documentIdB, case_id: caseId }),
    });
  }

  extractChronology(body: { text?: string; document_id?: string; case_id?: string }) {
    return this.request<Record<string, unknown>>("/api/intelligence/chronology", {
      method: "POST",
      body: JSON.stringify(body),
    });
  }

  diligenceAsk(caseId: string, question: string) {
    return this.request<Record<string, unknown>>("/api/intelligence/diligence", {
      method: "POST",
      body: JSON.stringify({ case_id: caseId, question }),
    });
  }

  runPlaybook(playbookId: string, caseId: string) {
    return this.request<Record<string, unknown>>(`/api/intelligence/playbooks/${playbookId}/run`, {
      method: "POST",
      body: JSON.stringify({ case_id: caseId }),
    });
  }

  deleteCaseDocument(caseId: string, documentId: string) {
    return this.request<void>(`/api/cases/${caseId}/documents/${documentId}`, { method: "DELETE" });
  }

  talkAboutCase(caseId: string) {
    return this.request<{ conversation_id: string; case_id: string; title: string }>(
      `/api/cases/${caseId}/talk`,
      { method: "POST" },
    );
  }

  getConversation(id: string) {
    return this.request<ConversationDetail>(`/api/conversations/${id}`);
  }

  deleteConversation(id: string) {
    return this.request<void>(`/api/conversations/${id}`, { method: "DELETE" });
  }

  sendMessage(conversationId: string, content: string, language?: string) {
    return this.request<Message>(`/api/conversations/${conversationId}/messages`, {
      method: "POST",
      body: JSON.stringify({ content, language }),
    });
  }

  searchLegal(query: string, jurisdiction?: string) {
    return this.request<{ hits: unknown[]; uncertainty?: string }>("/api/legal/search", {
      method: "POST",
      body: JSON.stringify({ query, jurisdiction }),
    });
  }

  learningProgress() {
    return this.request<unknown[]>("/api/learning/progress");
  }

  createQuiz(topic: string, level = "beginner", count = 5) {
    return this.request<{ questions: unknown[]; study_tip?: string }>("/api/learning/quiz", {
      method: "POST",
      body: JSON.stringify({ topic, level, count }),
    });
  }

  submitQuiz(body: { topic: string; questions: unknown[]; answers: unknown[]; level?: string }) {
    return this.request<{ score: number; total: number }>("/api/learning/quiz/submit", {
      method: "POST",
      body: JSON.stringify(body),
    });
  }

  listResearchNotes() {
    return this.request<unknown[]>("/api/research/notes");
  }

  createResearchNote(body: { title: string; content?: string; citations?: unknown[]; ai_analysis?: string; source_material?: unknown[] }) {
    return this.request<unknown>("/api/research/notes", {
      method: "POST",
      body: JSON.stringify(body),
    });
  }

  createVoiceSession(body: { conversation_id?: string; language?: string; consent_given: boolean }) {
    return this.request<unknown>("/api/voice/sessions", {
      method: "POST",
      body: JSON.stringify(body),
    });
  }

  voiceTransition(sessionId: string, event: string, transcript?: string) {
    return this.request<unknown>(`/api/voice/sessions/${sessionId}/transition`, {
      method: "POST",
      body: JSON.stringify({ event, transcript }),
    });
  }

  confirmVoice(sessionId: string, confirmed_transcript: string) {
    return this.request<unknown>(`/api/voice/sessions/${sessionId}/confirm`, {
      method: "POST",
      body: JSON.stringify({ confirmed_transcript }),
    });
  }

  listSavedPrompts() {
    return this.request<
      Array<{
        id: string;
        title: string;
        body: string;
        category: string;
        language: string;
        is_shared_firm: boolean;
        created_at: string;
        updated_at: string;
      }>
    >("/api/workspace/prompts");
  }

  createSavedPrompt(body: {
    title: string;
    body: string;
    category?: string;
    language?: string;
    is_shared_firm?: boolean;
  }) {
    return this.request("/api/workspace/prompts", { method: "POST", body: JSON.stringify(body) });
  }

  deleteSavedPrompt(id: string) {
    return this.request<void>(`/api/workspace/prompts/${id}`, { method: "DELETE" });
  }

  analyseMeeting(body: { transcript: string; title?: string; case_id?: string; language?: string }) {
    return this.request<Record<string, unknown>>("/api/workspace/meetings", {
      method: "POST",
      body: JSON.stringify(body),
    });
  }

  verifyCitations(answer: string, sources: unknown[] = []) {
    return this.request<Record<string, unknown>>("/api/workspace/citations/verify", {
      method: "POST",
      body: JSON.stringify({ answer, sources }),
    });
  }

  citationGuard(answer: string, sources: unknown[] = []) {
    return this.request<Record<string, unknown>>("/api/workspace/citations/guard", {
      method: "POST",
      body: JSON.stringify({ answer, sources }),
    });
  }

  getTrustStatus() {
    return this.request<{
      data_region: string;
      encryption_at_rest: boolean;
      default_training_consent: boolean;
      human_in_loop_exports: boolean;
      note: string;
    }>("/trust");
  }

  // Matter workspace
  getMatterWorkspace(caseId: string) {
    return this.request<Record<string, unknown>>(`/api/cases/${caseId}/workspace`);
  }

  updateCaseStrategy(caseId: string, body: { strategy?: string; summary?: string }) {
    return this.request(`/api/cases/${caseId}/strategy`, { method: "PATCH", body: JSON.stringify(body) });
  }

  listParties(caseId: string) {
    return this.request(`/api/cases/${caseId}/parties`);
  }

  createParty(caseId: string, body: { name: string; role?: string; notes?: string }) {
    return this.request(`/api/cases/${caseId}/parties`, { method: "POST", body: JSON.stringify(body) });
  }

  deleteParty(caseId: string, partyId: string) {
    return this.request<void>(`/api/cases/${caseId}/parties/${partyId}`, { method: "DELETE" });
  }

  listIssues(caseId: string) {
    return this.request(`/api/cases/${caseId}/issues`);
  }

  createIssue(caseId: string, body: { title: string; status?: string; priority?: string }) {
    return this.request(`/api/cases/${caseId}/issues`, { method: "POST", body: JSON.stringify(body) });
  }

  briefIssue(caseId: string, issueId: string) {
    return this.request(`/api/cases/${caseId}/issues/${issueId}/brief`, { method: "POST" });
  }

  deleteIssue(caseId: string, issueId: string) {
    return this.request<void>(`/api/cases/${caseId}/issues/${issueId}`, { method: "DELETE" });
  }

  listTimeline(caseId: string) {
    return this.request(`/api/cases/${caseId}/timeline`);
  }

  createTimelineEvent(
    caseId: string,
    body: { title: string; event_date?: string; description?: string; source_document_id?: string; exhibit_id?: string },
  ) {
    return this.request(`/api/cases/${caseId}/timeline`, { method: "POST", body: JSON.stringify(body) });
  }

  deleteTimelineEvent(caseId: string, eventId: string) {
    return this.request<void>(`/api/cases/${caseId}/timeline/${eventId}`, { method: "DELETE" });
  }

  listExhibits(caseId: string) {
    return this.request(`/api/cases/${caseId}/exhibits`);
  }

  createExhibit(
    caseId: string,
    body: {
      exhibit_no: string;
      label: string;
      document_id?: string;
      event_date?: string;
      notes?: string;
      binder_order?: number;
    },
  ) {
    return this.request(`/api/cases/${caseId}/exhibits`, { method: "POST", body: JSON.stringify(body) });
  }

  exhibitFromDocument(caseId: string, body: { document_id: string; exhibit_no?: string; label?: string; notes?: string }) {
    return this.request(`/api/cases/${caseId}/exhibits/from-document`, {
      method: "POST",
      body: JSON.stringify(body),
    });
  }

  deleteExhibit(caseId: string, exhibitId: string) {
    return this.request<void>(`/api/cases/${caseId}/exhibits/${exhibitId}`, { method: "DELETE" });
  }

  listShares(caseId: string) {
    return this.request(`/api/cases/${caseId}/shares`);
  }

  createShare(caseId: string, body: { email: string; role?: string; folder_id?: string }) {
    return this.request(`/api/cases/${caseId}/shares`, { method: "POST", body: JSON.stringify(body) });
  }

  deleteShare(caseId: string, shareId: string) {
    return this.request<void>(`/api/cases/${caseId}/shares/${shareId}`, { method: "DELETE" });
  }

  askMatter(caseId: string, question: string, language = "en") {
    return this.request<Record<string, unknown>>(`/api/cases/${caseId}/ask`, {
      method: "POST",
      body: JSON.stringify({ question, language }),
    });
  }

  listWorkProducts(caseId: string) {
    return this.request<
      Array<{
        id: string;
        title: string;
        kind: string;
        body_html: string;
        body_markdown: string;
        version: number;
        parent_id?: string | null;
        created_at: string;
        updated_at: string;
      }>
    >(`/api/cases/${caseId}/work-products`);
  }

  saveWorkProduct(
    caseId: string,
    body: {
      title: string;
      kind?: string;
      body_html?: string;
      body_markdown?: string;
      new_version?: boolean;
    },
  ) {
    return this.request<{
      id: string;
      title: string;
      kind: string;
      body_html: string;
      body_markdown: string;
      version: number;
      parent_id?: string | null;
      created_at: string;
      updated_at: string;
    }>(`/api/cases/${caseId}/work-products`, {
      method: "POST",
      body: JSON.stringify({
        title: body.title,
        kind: body.kind || "analysis",
        body_html: body.body_html || "",
        body_markdown: body.body_markdown || "",
        new_version: Boolean(body.new_version),
      }),
    });
  }

  getExtractionGrid(caseId: string) {
    return this.request<{
      columns: Array<{ id: string; label: string }>;
      rows: Array<{
        document_id: string;
        filename: string;
        doc_kind: string;
        verified: boolean;
        fields: Record<string, unknown>;
        summary?: string;
      }>;
    }>(`/api/cases/${caseId}/extraction-grid`);
  }

  patchExtractionGrid(
    caseId: string,
    body: {
      columns?: Array<{ id: string; label: string }>;
      cell?: { document_id: string; field_id: string; value: unknown };
    },
  ) {
    return this.request<{
      columns: Array<{ id: string; label: string }>;
      rows: Array<{
        document_id: string;
        filename: string;
        doc_kind: string;
        verified: boolean;
        fields: Record<string, unknown>;
        summary?: string;
      }>;
    }>(`/api/cases/${caseId}/extraction-grid`, {
      method: "PATCH",
      body: JSON.stringify(body),
    });
  }

  createCourtPack(
    caseId: string,
    body: {
      pack_type?: string;
      work_product_id?: string;
      include_vault_files?: boolean;
      submit_review?: boolean;
    } = {},
  ) {
    return this.request<{
      pack_id: string;
      filename: string;
      pack_type: string;
      review_id?: string | null;
      bytes: number;
      message?: string;
    }>(`/api/cases/${caseId}/court-pack`, {
      method: "POST",
      body: JSON.stringify(body),
    });
  }

  listProcedures() {
    return this.request<Array<{ id: string; title: string; summary?: string }>>("/api/cases/procedures");
  }

  runProcedure(caseId: string, procedureId: string, facts = "") {
    return this.request<Record<string, unknown>>(`/api/cases/${caseId}/procedures/run`, {
      method: "POST",
      body: JSON.stringify({ procedure_id: procedureId, facts }),
    });
  }

  async legalCodeMap(ref?: string) {
    const q = ref ? `?ref=${encodeURIComponent(ref)}` : "";
    const res = await this.request<{
      ref?: string | null;
      entries: Array<{
        id?: string;
        old_ref: string;
        new_ref: string;
        act_pair?: string;
        notes?: string;
        source_url?: string;
        chip?: string;
      }>;
    }>(`/api/legal/code-map${q}`);
    return res.entries || [];
  }

  listReviews(statusFilter?: string) {
    const q = statusFilter ? `?status_filter=${encodeURIComponent(statusFilter)}` : "";
    return this.request<
      Array<{
        id: string;
        kind: string;
        status: string;
        case_id?: string | null;
        integrity_score?: number | null;
        reviewer_note?: string | null;
        title?: string | null;
        created_at: string;
      }>
    >(`/api/workspace/reviews${q}`);
  }

  approveReview(id: string, body: { note?: string; override_integrity?: boolean } = {}) {
    return this.request(`/api/workspace/reviews/${id}/approve`, {
      method: "POST",
      body: JSON.stringify(body),
    });
  }

  rejectReview(id: string, note?: string) {
    return this.request(`/api/workspace/reviews/${id}/reject`, {
      method: "POST",
      body: JSON.stringify({ note }),
    });
  }

  async downloadReview(reviewId: string) {
    const headers = new Headers();
    const token = this.opts.getAccessToken?.();
    if (token) headers.set("Authorization", `Bearer ${token}`);
    const res = await fetch(`${this.opts.baseUrl}/api/workspace/reviews/${reviewId}/download`, {
      method: "GET",
      headers,
    });
    if (res.status === 401) this.opts.onUnauthorized?.();
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: res.statusText }));
      throw new Error(typeof err.detail === "string" ? err.detail : "Download failed");
    }
    const blob = await res.blob();
    const cd = res.headers.get("Content-Disposition") || "";
    const match = /filename="?([^"]+)"?/.exec(cd);
    return { blob, filename: match?.[1] || "ata-export.docx" };
  }

  voiceDraft(body: {
    transcript: string;
    template_id?: string;
    jurisdiction?: string;
    language?: string;
    case_id?: string;
  }) {
    return this.request<Record<string, unknown>>("/api/workspace/voice-draft", {
      method: "POST",
      body: JSON.stringify(body),
    });
  }

  listAudit(limit = 50) {
    return this.request<
      Array<{
        id: string;
        action: string;
        resource_type?: string;
        resource_id?: string;
        meta?: Record<string, unknown>;
        created_at: string;
      }>
    >(`/api/workspace/audit?limit=${limit}`);
  }

  listPortals(jurisdiction?: string) {
    const q = jurisdiction ? `?jurisdiction=${encodeURIComponent(jurisdiction)}` : "";
    return this.request<Array<{ name: string; url: string; kind: string }>>(`/api/workspace/portals${q}`);
  }

  legalAid(jurisdiction?: string) {
    const q = jurisdiction ? `?jurisdiction=${encodeURIComponent(jurisdiction)}` : "";
    return this.request<Record<string, unknown>>(`/api/workspace/legal-aid${q}`);
  }

  caseConversations(caseId: string) {
    return this.request<Array<{ id: string; title: string; language: string; updated_at: string; created_at: string }>>(
      `/api/workspace/cases/${caseId}/conversations`,
    );
  }

  /** Submit export for human-in-loop review (returns review_id, not a file). */
  async exportDocument(body: {
    title: string;
    body_markdown: string;
    citations?: unknown[];
    format?: "docx" | "pdf";
    case_id?: string;
  }) {
    return this.request<{
      review_id: string;
      status: string;
      integrity_score?: number;
      unsupported_count?: number;
      message?: string;
    }>("/api/workspace/export", {
      method: "POST",
      body: JSON.stringify(body),
    });
  }
}

export function createApiClient(opts: ApiClientOptions) {
  return new AtaApiClient(opts);
}
