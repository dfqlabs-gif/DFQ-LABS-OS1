export type { OutboundMessage } from "./lib/outbound";
import type { OutboundMessage } from "./lib/outbound";
import type { RemovedConversationEvent } from "./lib/conversationEvents";
import type { HarryMemory } from "./lib/harryMemory";

export interface LeadAttachment {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  // Raw text (text/json/html) or base64 data URL (pdf/images). Stored separately
  // in the lead_attachments table — NOT embedded in the lead JSON. Present only
  // when explicitly loaded on demand; absent in list/import payloads.
  content?: string;
  uploadedAt: string;
}

export interface Lead {
  id: string;
  name: string;
  company: string;
  phone?: string;
  instagram?: string;
  whatsapp?: string;
  email?: string;
  website?: string;
  linkedin?: string;
  source: string;
  clientType: string;
  service: string;
  status: string;
  priority: string;
  assignedTo: string;
  notes: string;
  dmText: string;
  prospectInitialResponse: string;
  prospectLatestResponse: string;
  conversationLog: Array<{
    id?: string;
    ts: string;
    type: "dm" | "reply" | "note" | "status_change";
    direction?: "inbound" | "outbound";
    outboundId?: string;
    messageType?: string;
    source?: string;
    status?: "sent" | "reversed";
    label: string;
    text: string;
    by: string;
  }>;
  nextAction: string;
  nextActionDate: string;
  dateAdded: string;
  lastContacted: string;
  lastMeaningfulTouchpoint: string;
  awaitingReplySince: string;
  meetingScheduledAt: string;
  meetingPrepNote: string;
  followUpCount: number;
  weekAdded: string;
  completedFollowUps: string[];
  deliveryStage?: string;
  deliveryNote?: string;
  betaCandidate: boolean;
  autoFollowUpDate: string | null;
  autoFollowUpReason: string;
  aiBucket?: string;
  aiReason?: string;
  aiNextAction?: string;
  aiClassifiedAt?: string;
  // Lead integrity / duplicate-prevention system
  mergedInto?: string;
  mergedFrom?: string[];
  auditLog?: Array<{
    ts: string;
    by: string;
    action: string;
    field?: string;
    previousValue?: string;
    newValue?: string;
  }>;
  attachments?: LeadAttachment[];
  outboundMessages?: OutboundMessage[];
  // Founder-curated Harry memory. Original conversation records remain authoritative.
  harryMemory?: HarryMemory;
  // Server-only reversible deletion tombstones. They are excluded from AI
  // conversation context and preserve an exact event for an immediate Undo.
  removedConversationEvents?: RemovedConversationEvent[];
}

export interface Stats {
  xp: number;
  completedDates: string[];
  totalFollowUps: number;
  nnd: Record<string, string[]>;
  dailyQueue: any;
  ignoredDuplicatePairs?: string[];
}
