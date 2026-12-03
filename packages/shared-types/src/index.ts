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
