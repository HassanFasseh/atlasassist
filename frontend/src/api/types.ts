export interface Credentials {
  email: string;
  password: string;
}

export interface PublicUser {
  id: number;
  email: string;
  role: "employee" | "technician";
  created_at: string;
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
}

export interface DocumentResponse {
  id: number;
  user_id: number;
  original_filename: string;
  storage_path: string;
  content_type: string;
  file_size_bytes: number;
  sha256_digest: string;
  status: string;
  is_shared: boolean;
  created_at: string;
}

export interface DocumentTextResponse {
  id: number;
  status: string;
  extracted_text: string | null;
  extraction_error: string | null;
}

export interface ChatSessionResponse {
  id: number;
  title: string;
  created_at: string;
}

export interface ChatMessageResponse {
  id: number;
  role: "user" | "assistant";
  content: string;
  created_at: string;
  sources: QuerySourceResponse[];
}

export interface QuerySourceResponse {
  citation_id: number;
  document_id: number;
  chunk_id: number;
  chunk_order: number;
  distance: number;
  document_name: string | null;
  page_start: number | null;
  page_end: number | null;
  excerpt: string | null;
}

export interface ChatQuestionResponse {
  query_id: number;
  assistant_message_id: number;
  answer: string;
  context_available: boolean;
  sources: QuerySourceResponse[];
  citation_validation: Record<string, unknown>;
}

export interface TicketContent {
  title: string;
  description: string;
  category: "account" | "hardware" | "software" | "network" | "security" | "other";
  priority: "low" | "medium" | "high";
}

export interface TicketResponse extends TicketContent {
  id: number;
  status: "draft" | "created";
  created_at: string;
  confirmed_at: string | null;
  requester_email: string;
  is_mine: boolean;
}
