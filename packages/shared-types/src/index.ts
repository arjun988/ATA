export type UserRole = "citizen" | "student" | "professional" | "admin";
export type ConversationMode = "citizen" | "student" | "professional";
export type MessageRole = "user" | "assistant" | "system";

export type LanguageCode =
  | "en"
  | "hi"
  | "bn"
  | "mr"
  | "ta"
  | "te"
  | "kn"
  | "ml"
  | "gu"
  | "pa"
  | "or"
  | "as"
  | "ur";

export interface LanguageOption {
  code: LanguageCode;
  name: string;
  native: string;
}

export interface User {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  organization_id: string;
  organization_role: "super_admin" | "admin" | "member";
  email_verified_at: string | null;
  is_active: boolean;
  preferred_language: LanguageCode | string;
  onboarding_completed: boolean;
  voice_consent: boolean;
  training_consent: boolean;
  created_at: string;
}

export interface TokenResponse {
  access_token: string;
  refresh_token: string;
  token_type: string;
}

export interface Conversation {
  id: string;
  mode: ConversationMode;
  title: string;
  language: string;
  jurisdiction?: string | null;
  case_id?: string | null;
  created_at: string;
  updated_at: string;
}

export type CaseStatus = "open" | "archived";

export interface DiaryContent {
  entry_date: string;
  title: string;
  body: string;
}

export interface DiarySummary {
  id: string;
  case_id: string;
  entry_date: string;
  title: string;
  excerpt: string;
  author_id: string | null;
  author_name: string | null;
  version: number;
  created_at: string;
  updated_at: string;
}

export interface DiaryEntry extends DiarySummary { body: string; }
export interface DiaryPage { items: DiarySummary[]; total: number; can_write: boolean; }
export interface DiaryDraftContent extends DiaryContent { entry_id: string; entry_version: number | null; }
export interface DiaryDraft { draft: DiaryDraftContent | null; version: number; updated_at: string | null; }

export interface DebriefSourceItem { text: string; source_quote: string; }
export interface DebriefFollowUp extends DebriefSourceItem { owner_hint: string | null; deadline_hint: string | null; }
export interface DebriefSuggestions {
  summary: DebriefSourceItem;
  facts: DebriefSourceItem[];
  issues: DebriefSourceItem[];
  decisions: DebriefSourceItem[];
  follow_ups: DebriefFollowUp[];
  open_questions: string[];
}
export interface DebriefPreview {
  preview_id: string;
  entry_id: string;
  entry_version: number;
  generated_at: string;
  prompt_version: string;
  suggestions: DebriefSuggestions;
}

export interface DebriefReviewItem { id: string; text: string; included: boolean; owner: string; deadline: string; }
export interface DebriefReviewSummary {
  id: string; entry_id: string; source_version: number; status: "pending" | "approved" | "discarded" | "stale";
  version: number; created_at: string; updated_at: string; approved_at: string | null; published_version: number | null;
}
export interface DebriefReview extends DebriefReviewSummary {
  source: DiaryContent; suggestions: DebriefSuggestions; items: DebriefReviewItem[]; prompt_version: string;
  approved_text: string | null; approved_by_name: string | null;
}
export interface DebriefApprovalHistory extends DebriefReviewSummary {
  source: DiaryContent; approved_by_id: string | null; approved_by_name: string; approved_text: string; is_current_version: boolean;
}
export interface DebriefPublication { review_id: string; published_version: number; already_published: boolean; entry: DiaryEntry; }

export type MatterTaskStatus = "open" | "in_progress" | "done" | "cancelled";
export type MatterTaskPriority = "low" | "normal" | "high";
export interface MatterTaskContent {
  title: string; description: string; status: MatterTaskStatus; priority: MatterTaskPriority;
  assignee_id: string | null; due_date: string | null;
}
export interface TaskFollowUp {
  review_id: string; item_id: string; entry_id: string; entry_title: string;
  source_version: number; published_version: number; approved_at: string;
  text: string; owner_hint: string; deadline_hint: string; is_current_version: boolean;
}
export interface MatterTask extends MatterTaskContent {
  id: string; case_id: string; version: number; assignee_name: string | null; assignee_available: boolean;
  created_by_name: string | null; updated_by_name: string | null; completed_by_name: string | null;
  completed_at: string | null; created_at: string; updated_at: string; source: TaskFollowUp | null;
}
export interface MatterTaskPage { items: MatterTask[]; total: number; counts: Partial<Record<MatterTaskStatus, number>>; can_write: boolean; }
export interface TaskAssignee { id: string; name: string; email: string; }

export type TimeSourceKind = "task" | "debrief";
export type CourtObservationKind = "hearing" | "cause_list" | "order" | "status";
export interface CourtProfileContent {
  court_name: string; court_level: "district" | "high" | "supreme" | "tribunal" | "other";
  case_number: string; cnr: string; portal_url: string; notes: string;
}
export interface CourtProfile extends CourtProfileContent { version: number; updated_at: string; }
export interface CourtObservationContent {
  kind: CourtObservationKind; title: string; notes: string; event_date: string | null; hearing_date_unavailable: boolean;
  source_type: "official_portal" | "court_document" | "other"; source_url: string;
  source_reference: string; checked_at: string;
}
export interface CourtObservationSummary {
  id: string; kind: CourtObservationKind; status: "active" | "withdrawn"; version: number;
  title: string; event_date: string | null; checked_at: string; created_at: string; recorded_by_name: string;
  recorded_by_id: string; profile_version: number; historical_profile: boolean;
}
export interface CourtObservation extends CourtObservationSummary {
  snapshot: CourtObservationContent & { profile: CourtProfileContent; actor_id: string; actor_name: string; profile_version: number };
  withdrawal: { reason: string; actor_id: string; actor_name: string; at: string } | null;
}
export interface CourtTracker {
  profile: CourtProfile | null; latest_hearing: CourtObservation | null; latest_checked_at: string | null;
  mode: "manual"; automatic_sync: false;
}
export type ClientUpdateLanguage = "en" | "hi" | "mr";
export interface ClientUpdateContent {
  recipient_name: string; recipient_email: string; subject: string; body: string; language: ClientUpdateLanguage;
}
export interface ClientUpdateSuggestion {
  subject: string; body: string; language: ClientUpdateLanguage; prompt_version: string;
  paragraphs: { text: string; source_quote: string }[]; reviewer_notes: string[];
}
export interface ClientUpdateSummary {
  id: string; version: number; status: "draft"; subject: string; created_at: string; updated_at: string;
  has_source: boolean; has_suggestion: boolean;
}
export interface ClientUpdateDraft extends ClientUpdateSummary, ClientUpdateContent {
  source: TimeSource | null; source_token: string | null; suggestion: ClientUpdateSuggestion | null;
  generation: { request_id: string; base_version: number; generated_at: string; prompt_version: string; source_token: string } | null;
}
export interface ClientUpdateApprovalSummary {
  id: string; version: number; status: "approved" | "withdrawn"; subject: string; approved_at: string;
  author_name: string; author_id: string; delivery_status: "not_sent";
}
export interface ClientUpdateApproval {
  id: string; version: number; status: "approved" | "withdrawn"; approved_at: string; delivery_status: "not_sent";
  snapshot: { content: ClientUpdateContent; source: TimeSource | null; actor_id: string; actor_name: string; approved_at: string };
  withdrawal: { reason: string; actor_id: string; actor_name: string; at: string } | null;
}
export interface TimeSource {
  kind: TimeSourceKind; id: string; version: number; title: string; text: string;
  published_version: number | null; entry_id: string | null; approved_at: string | null;
  is_current_version: boolean; available: boolean;
}
export interface TimeDraftContent { work_date: string | null; duration_minutes: number | null; billable: boolean | null; narrative: string; }
export interface TimeDraftSummary {
  id: string; case_id: string; status: "draft"; version: number; work_date: string | null;
  duration_minutes: number | null; billable: boolean | null; excerpt: string; source_kind: TimeSourceKind | null;
  complete: boolean; created_at: string; updated_at: string;
}
export interface TimeDraft extends TimeDraftSummary {
  narrative: string; source: TimeSource | null; source_token: string | null;
  replaces_id: string | null; correction_reason: string | null;
}
export interface TimeRecordSummary {
  id: string; status: "approved" | "voided" | "superseded"; version: number; user_id: string;
  author_name: string; approved_at: string; work_date: string; duration_minutes: number;
  billable: boolean; excerpt: string; replaces_id: string | null;
}
export interface TimeRecord extends TimeRecordSummary {
  snapshot: { work_date: string; duration_minutes: number; billable: boolean; narrative: string;
    actor_id: string; actor_name: string; approved_at: string; source: TimeSource | null;
    replaces_id: string | null; correction_reason: string | null };
  replacement_id: string | null;
  invalidation: { actor_id: string; actor_name: string; at: string; kind: "voided" | "superseded";
    reason: string; replacement_id: string | null } | null;
}
export interface TimeHistoryPage {
  items: TimeRecordSummary[]; total: number; billable_minutes: number; non_billable_minutes: number;
}
export interface TimeDraftPage { items: TimeDraftSummary[]; total: number; unapproved_minutes: number; }
export interface TimeDraftCreate {
  draft_id: string; work_date: string | null; source_kind?: TimeSourceKind; source_id?: string; source_version?: number;
}

export interface CaseProvision {
  ref: string;
  why?: string;
  confidence?: string;
}

export interface CaseDocumentAnalysis {
  summary?: string;
  document_type?: string;
  key_facts?: string[];
  provisions?: CaseProvision[];
  articles?: CaseProvision[];
  next_steps?: string[];
  risks?: string[];
  disclaimer?: string;
  is_ai_analysis?: boolean;
  [key: string]: unknown;
}

export interface CaseDocument {
  id: string;
  filename: string;
  content_type: string;
  doc_kind: string;
  folder_id?: string | null;
  version?: number;
  parent_document_id?: string | null;
  analysis: CaseDocumentAnalysis;
  extracted_preview?: string | null;
  created_at: string;
}

export interface Case {
  id: string;
  title: string;
  status: CaseStatus;
  jurisdiction?: string | null;
  summary?: string | null;
  strategy?: string | null;
  data_region?: string;
  document_count: number;
  created_at: string;
  updated_at: string;
}

export interface CaseFolder {
  id: string;
  name: string;
  parent_id?: string | null;
  created_at: string;
}

export interface CaseParty {
  id: string;
  name: string;
  role: string;
  notes?: string | null;
  created_at: string;
  updated_at: string;
}

export interface CaseIssue {
  id: string;
  title: string;
  status: string;
  priority: string;
  authorities?: Array<{ ref?: string; why?: string; confidence?: string }>;
  outline?: string | null;
  created_at: string;
  updated_at: string;
}

export interface CaseExhibit {
  id: string;
  exhibit_no: string;
  label: string;
  document_id?: string | null;
  event_date?: string | null;
  notes?: string | null;
  binder_order: number;
  created_at: string;
}

export interface CaseTimelineEvent {
  id: string;
  title: string;
  event_date?: string | null;
  description?: string | null;
  source_document_id?: string | null;
  exhibit_id?: string | null;
  created_at: string;
}

export interface CaseShare {
  id: string;
  grantee_user_id: string;
  email?: string | null;
  role: string;
  folder_id?: string | null;
  created_at: string;
}

export interface OutboundReview {
  id: string;
  kind: string;
  status: string;
  case_id?: string | null;
  integrity_score?: number | null;
  reviewer_note?: string | null;
  title?: string | null;
  created_at: string;
  updated_at?: string;
}

export interface CaseDetail extends Case {
  documents: CaseDocument[];
  folders?: CaseFolder[];
  parties?: CaseParty[];
  issues?: CaseIssue[];
  exhibits?: CaseExhibit[];
  timeline?: CaseTimelineEvent[];
  my_role?: string;
  folder_scope?: string | null;
  rollup: {
    provisions: CaseProvision[];
    articles: CaseProvision[];
    next_steps: string[];
    document_count: number;
  };
}

export interface PlaybookSummary {
  id: string;
  title: string;
  category: string;
  jurisdictions: string[];
  summary: string;
}

export interface DraftTemplate {
  id: string;
  title: string;
  category: string;
  description: string;
}

export interface Citation {
  title: string;
  source_url: string;
  source_authority?: string;
  jurisdiction?: string;
  provision_ref?: string | null;
  snippet?: string;
  score?: number;
}

export interface Message {
  id: string;
  role: MessageRole;
  content: string;
  language?: string | null;
  structured?: Record<string, unknown>;
  citations?: Citation[];
  created_at: string;
}

export interface ConversationDetail extends Conversation {
  messages: Message[];
}

export type VoiceState =
  | "IDLE"
  | "RECORDING"
  | "TRANSCRIBING"
  | "AWAITING_CONFIRMATION"
  | "PROCESSING"
  | "SPEAKING"
  | "ERROR"
  | "INTERRUPTED";

export const SUPPORTED_LANGUAGES: LanguageOption[] = [
  { code: "en", name: "English", native: "English" },
  { code: "hi", name: "Hindi", native: "हिन्दी" },
  { code: "bn", name: "Bengali", native: "বাংলা" },
  { code: "mr", name: "Marathi", native: "मराठी" },
  { code: "ta", name: "Tamil", native: "தமிழ்" },
  { code: "te", name: "Telugu", native: "తెలుగు" },
  { code: "kn", name: "Kannada", native: "ಕನ್ನಡ" },
  { code: "ml", name: "Malayalam", native: "മലയാളം" },
  { code: "gu", name: "Gujarati", native: "ગુજરાતી" },
  { code: "pa", name: "Punjabi", native: "ਪੰਜਾਬੀ" },
  { code: "or", name: "Odia", native: "ଓଡ଼ିଆ" },
  { code: "as", name: "Assamese", native: "অসমীয়া" },
  { code: "ur", name: "Urdu", native: "اردو" },
];
