import type { Lead } from "../types";
import { conversationEventId } from "./conversationEvents";

export type HarryRelationship =
  | "COLD" | "CONTACTED" | "WARM" | "ESTABLISHED" | "COMMERCIAL"
  | "DORMANT" | "NURTURE" | "CLOSED_WON" | "CLOSED_LOST";
export type HarryTemporalStatus = "UNKNOWN" | "RECENT" | "DEVELOPING" | "STALE" | "DORMANT" | "LONG_DORMANT";
export type HarryEvidence = "VERIFIED_FACT" | "REASONABLE_OBSERVATION" | "UNKNOWN";

export interface HarryMemoryNote {
  id: string;
  content: string;
  category: "CONTEXT" | "COMMITMENT" | "OBJECTION" | "PREFERENCE" | "CORRECTION";
  evidence: HarryEvidence;
  source: string;
  sourceRecordId?: string;
  status?: "INFO" | "OPEN" | "FULFILLED";
  createdAt: string;
  createdBy: string;
}
export interface HarryMemory {
  version: 1;
  relationshipOverride?: HarryRelationship | null;
  notes: HarryMemoryNote[];
  updatedAt: string;
}
/** Merge a browser's memory edit without allowing an older snapshot to erase founder notes. */
export function mergeHarryMemory(current?: HarryMemory, incoming?: HarryMemory): HarryMemory | undefined {
  if (!incoming) return current;
  const notesById = new Map<string, HarryMemoryNote>();
  for (const note of current?.notes || []) notesById.set(String(note.id), note);
  for (const note of incoming.notes || []) notesById.set(String(note.id), note);
  return {
    ...current,
    ...incoming,
    relationshipOverride: Object.prototype.hasOwnProperty.call(incoming, "relationshipOverride") ? incoming.relationshipOverride : current?.relationshipOverride,
    version: 1,
    notes: [...notesById.values()],
    updatedAt: incoming.updatedAt || current?.updatedAt || new Date().toISOString(),
  };
}

export type HarrySignalCategory =
  | "PROSPECT_REQUEST" | "PROSPECT_QUESTION" | "PROSPECT_OBJECTION"
  | "PROSPECT_AGREEMENT" | "PROSPECT_REJECTION" | "DFQLABS_COMMITMENT";
export interface HarryConversationSignal {
  category: HarrySignalCategory;
  evidence: HarryEvidence;
  sourceId: string;
  at: string;
  text: string;
}

export interface HarryMemorySnapshot {
  relationship: HarryRelationship;
  underlyingRelationship: HarryRelationship;
  temporalStatus: HarryTemporalStatus;
  firstContactAt: string | null;
  lastOutboundAt: string | null;
  lastInboundAt: string | null;
  lastMeaningfulInteractionAt: string | null;
  daysSinceMeaningfulInteraction: number | null;
  outboundCount: number;
  followUpCount: number;
  auditDelivered: boolean;
  meetingBooked: boolean;
  proposalSent: boolean;
  commitments: Array<{ text: string; sourceId: string; at: string; confidence: "REASONABLE_OBSERVATION" }>;
  signals: HarryConversationSignal[];
  events: Array<{ id: string; at: string; direction: string; label: string; text: string }>;
  rollingSummary: string[];
  evidenceConfidence: "HIGH" | "MODERATE" | "LOW";
  memoryUpdatedAt: string | null;
  requiresFounderReview: boolean;
  reviewReason: string | null;
  notes: HarryMemoryNote[];
}

const dateMs = (value?: string | null) => {
  if (!value) return null;
  const ms = new Date(value).getTime();
  return Number.isFinite(ms) ? ms : null;
};
const iso = (ms: number | null) => ms === null ? null : new Date(ms).toISOString();
const daysBetween = (from: number, to: number) => Math.max(0, Math.floor((to - from) / 86_400_000));

function temporal(days: number | null): HarryTemporalStatus {
  if (days === null) return "UNKNOWN";
  if (days <= 7) return "RECENT";
  if (days <= 21) return "DEVELOPING";
  if (days <= 45) return "STALE";
  if (days <= 90) return "DORMANT";
  return "LONG_DORMANT";
}

function classifyUnderlyingRelationship(lead: Lead, inboundCount: number, meaningfulCount: number, sentCount: number): HarryRelationship {
  if (lead.status === "Closed") return "CLOSED_WON";
  if (lead.status === "Lost") return "CLOSED_LOST";
  if (["Audit Requested", "Audit Delivered", "Value Given", "Discovery Call Booked", "Discovery Call Done", "Proposal Sent"].includes(lead.status)) return "COMMERCIAL";
  if (meaningfulCount >= 5 || (inboundCount >= 2 && meaningfulCount >= 3)) return "ESTABLISHED";
  if (inboundCount > 0) return "WARM";
  if (sentCount > 0 || !!lead.dmText || lead.status !== "New") return "CONTACTED";
  return "COLD";
}

function extractConversationSignals(events: HarryMemorySnapshot["events"]): HarryConversationSignal[] {
  const signals: HarryConversationSignal[] = [];
  for (const event of events) {
    const text = event.text.trim();
    if (!text) continue;
    const inbound = event.direction === "inbound";
    let category: HarrySignalCategory | null = null;
    if (inbound) {
      if (/\b(not interested|no thanks|not now|please stop|do not contact|don't contact|decline|we have decided not to)\b/i.test(text)) category = "PROSPECT_REJECTION";
      else if (/\b(too expensive|price is high|expensive|budget|can't afford|not within budget|concerned|concern|worried|risk|not comfortable|not ready|already (have|working|with))\b/i.test(text)) category = "PROSPECT_OBJECTION";
      else if (/\b(please send|send me|share (the|your|it)|provide|can you send|could you send|i need|we need|i want|would like to receive)\b/i.test(text)) category = "PROSPECT_REQUEST";
      else if (/\b(yes|sure|sounds good|let's talk|lets talk|interested|go ahead|proceed|okay|ok)\b/i.test(text)) category = "PROSPECT_AGREEMENT";
      else if (text.includes("?") || /\b(what|when|where|how|who|why|does|is|can|could|would)\b/i.test(text)) category = "PROSPECT_QUESTION";
    } else if (/\b(i('ll| will) send|i('ll| will) share|i('ll| will) prepare|i('ll| will) put together|i('ll| will) get back|we('ll| will) send|we('ll| will) share)\b/i.test(text)) {
      category = "DFQLABS_COMMITMENT";
    }
    if (category) signals.push({
      category,
      evidence: "REASONABLE_OBSERVATION",
      sourceId: event.id,
      at: event.at,
      text: text.slice(0, 500),
    });
  }
  return signals;
}

function rollingSummary(lead: Lead, events: HarryMemorySnapshot["events"], relationship: HarryRelationship, lastMeaningful: string | null, days: number | null): string[] {
  const summary: string[] = [];
  const first = events[0];
  if (first) summary.push(`Relationship origin: first recorded ${first.direction} interaction on ${first.at}; source ${first.id}.`);
  else summary.push("Relationship origin: no timestamped message evidence is currently available.");
  const inbound = events.filter(e => e.direction === "inbound");
  const outbound = events.filter(e => e.direction === "outbound");
  if (inbound.length) summary.push(`Prospect engagement: ${inbound.length} recorded inbound message(s); latest on ${inbound.at(-1)!.at}.`);
  if (outbound.length) summary.push(`DFQLABS communication: ${outbound.length} recorded sent outbound message(s); latest on ${outbound.at(-1)!.at}.`);
  const completed: string[] = [];
  if (["Audit Delivered", "Value Given", "Discovery Call Booked", "Discovery Call Done", "Proposal Sent", "Closed"].includes(lead.status)) completed.push("audit/value deliverable marked completed by CRM stage");
  if (["Discovery Call Done", "Proposal Sent", "Closed"].includes(lead.status)) completed.push("discovery call marked completed by CRM stage");
  if (["Proposal Sent", "Closed"].includes(lead.status)) completed.push("proposal marked sent by CRM stage");
  if (completed.length) summary.push(`CRM-recorded milestones: ${completed.join("; ")}.`);
  const openCommitments = (lead.harryMemory?.notes || []).filter(n => n.category === "COMMITMENT" && n.status !== "FULFILLED");
  if (openCommitments.length) summary.push(`Founder-tracked open commitments: ${openCommitments.map(n => n.content).join(" | ")}.`);
  if (lead.notes?.trim()) summary.push(`Existing CRM notes: ${lead.notes.trim().slice(0, 700)}`);
  summary.push(`Current relationship classification: ${relationship}. Last meaningful interaction: ${lastMeaningful || "unknown"} (${days === null ? "elapsed time unknown" : `${days} days ago`}).`);
  return summary;
}

export function buildHarryMemory(lead: Lead, now = new Date()): HarryMemorySnapshot {
  const nowMs = now.getTime();
  const events = (lead.conversationLog || [])
    .filter(e => (e.type === "dm" || e.type === "reply") && e.status !== "reversed")
    .map(e => ({
      id: conversationEventId(e), at: e.ts,
      direction: e.direction || (e.type === "reply" ? "inbound" : "outbound"),
      label: e.label || e.type, text: e.text || "",
    }))
    .filter(e => dateMs(e.at) !== null)
    .sort((a, b) => (dateMs(a.at) || 0) - (dateMs(b.at) || 0));

  const outboundRecords = (lead.outboundMessages || []).filter(m => m.status === "SENT" && dateMs(m.sentAt));
  const eventOutboundIds = new Set((lead.conversationLog || []).filter(e => e.status !== "reversed").map(e => e.outboundId).filter(Boolean));
  const outboundOnlyEvents = outboundRecords
    .filter(m => !eventOutboundIds.has(m.id))
    .map(m => ({ id: m.id, at: m.sentAt!, direction: "outbound", label: `${m.messageType} sent (outbound record)`, text: m.messageText || "" }));
  const allEvents = [...events, ...outboundOnlyEvents].sort((a, b) => (dateMs(a.at) || 0) - (dateMs(b.at) || 0));

  const firstContact = allEvents.length ? dateMs(allEvents[0].at) : null;
  const outboundTimes = [
    ...allEvents.filter(e => e.direction === "outbound").map(e => dateMs(e.at)),
    dateMs(lead.lastContacted),
  ].filter((x): x is number => x !== null);
  const inboundTimes = allEvents.filter(e => e.direction === "inbound").map(e => dateMs(e.at)).filter((x): x is number => x !== null);
  const meaningfulTimes = [...outboundTimes, ...inboundTimes, dateMs(lead.lastMeaningfulTouchpoint)]
    .filter((x): x is number => x !== null);
  const lastOutbound = outboundTimes.length ? Math.max(...outboundTimes) : null;
  const lastInbound = inboundTimes.length ? Math.max(...inboundTimes) : null;
  const lastMeaningful = meaningfulTimes.length ? Math.max(...meaningfulTimes) : null;
  const elapsed = lastMeaningful === null ? null : daysBetween(lastMeaningful, nowMs);
  const inboundCount = inboundTimes.length + (lead.prospectInitialResponse ? 1 : 0);
  const meaningfulCount = allEvents.length + (lead.prospectInitialResponse ? 1 : 0);
  const sentCount = outboundRecords.length || allEvents.filter(e => e.direction === "outbound").length;
  const underlyingRelationship = classifyUnderlyingRelationship(lead, inboundCount, meaningfulCount, sentCount);
  const override = lead.harryMemory?.relationshipOverride;
  const relationship = override || (
    ["WARM", "ESTABLISHED", "COMMERCIAL"].includes(underlyingRelationship) && elapsed !== null && elapsed > 45
      ? "DORMANT"
      : underlyingRelationship
  );
  const commitments = allEvents.filter(e =>
    e.direction === "outbound" &&
    /\b(i('ll| will) send|i('ll| will) share|i('ll| will) prepare|i('ll| will) put together|i('ll| will) get back|we('ll| will) send|we('ll| will) share)\b/i.test(e.text)
  ).map(e => ({ text: e.text.slice(0, 500), sourceId: e.id, at: e.at, confidence: "REASONABLE_OBSERVATION" as const }));
  const auditDelivered = ["Audit Delivered", "Value Given", "Discovery Call Booked", "Discovery Call Done", "Proposal Sent", "Closed"].includes(lead.status);
  const meetingBooked = !!lead.meetingScheduledAt || ["Discovery Call Booked", "Discovery Call Done", "Proposal Sent", "Closed"].includes(lead.status);
  const proposalSent = ["Proposal Sent", "Closed"].includes(lead.status);
  const notes = lead.harryMemory?.notes || [];
  const eventsForSummary = allEvents.map(e => ({ ...e, at: new Date(e.at).toISOString() }));
  const signals = extractConversationSignals(eventsForSummary);
  const lastMeaningfulIso = iso(lastMeaningful);
  const summary = rollingSummary(lead, eventsForSummary, relationship, lastMeaningfulIso, elapsed);
  const hasPriorContact = lead.status !== "New" || !!lead.dmText?.trim() || !!lead.prospectInitialResponse?.trim() || !!lead.prospectLatestResponse?.trim() || events.length > 0 || outboundRecords.length > 0;
  const requiresFounderReview = elapsed === null && hasPriorContact;

  return {
    relationship, underlyingRelationship, temporalStatus: temporal(elapsed),
    firstContactAt: iso(firstContact), lastOutboundAt: iso(lastOutbound), lastInboundAt: iso(lastInbound),
    lastMeaningfulInteractionAt: lastMeaningfulIso, daysSinceMeaningfulInteraction: elapsed,
    outboundCount: allEvents.filter(e => e.direction === "outbound").length, followUpCount: Math.max(0, lead.followUpCount || 0),
    auditDelivered, meetingBooked, proposalSent, commitments, signals, events: eventsForSummary, rollingSummary: summary,
    evidenceConfidence: allEvents.length >= 5 ? "HIGH" : allEvents.length > 0 ? "MODERATE" : "LOW",
    memoryUpdatedAt: lead.harryMemory?.updatedAt || null,
    requiresFounderReview,
    reviewReason: requiresFounderReview ? "This lead has recorded prior-contact evidence but no reliable timestamp for its meaningful interaction history. Review the timeline before sending an outbound message." : null,
    notes,
  };
}

/** Compact, source-aware memory injected into the one shared OS1 AI context. */
export function buildHarryMemoryContext(lead: Lead, now = new Date()): string {
  const m = buildHarryMemory(lead, now);
  const eventLines = m.events.slice(-40).map(e =>
    `[${e.at} | ${e.direction} | source:${e.id}] ${e.label}: ${e.text}`
  );
  const noteLines = m.notes.map(n =>
    `[${n.evidence} | ${n.category} | status:${n.status || "INFO"} | source:${n.source}${n.sourceRecordId ? `#${n.sourceRecordId}` : ""} | ${n.createdAt}] ${n.content}`
  );
  const signalLines = m.signals.slice(-20).map(s => `[${s.evidence} | ${s.category} | source:${s.sourceId} | ${s.at}] ${s.text}`);
  const commitmentLines = m.commitments.map(c =>
    `[REASONABLE_OBSERVATION | source:${c.sourceId} | ${c.at}] Possible promise (fulfilment not established): ${c.text}`
  );
  return `=== HARRY PERSISTENT PROSPECT MEMORY (derived from saved OS1 CRM records) ===
Relationship: ${m.relationship}
Available-history evidence confidence: ${m.evidenceConfidence} (this describes recorded evidence, not guaranteed completeness)
Founder memory last updated: ${m.memoryUpdatedAt || "No founder memory update recorded"}\nFounder review required: ${m.requiresFounderReview ? "YES — " + m.reviewReason : "NO timeline warning detected"}
Underlying relationship before dormancy/override: ${m.underlyingRelationship}
Elapsed-time classification: ${m.temporalStatus}
First recorded contact evidence: ${m.firstContactAt || "UNKNOWN"}
Last outbound: ${m.lastOutboundAt || "UNKNOWN"}
Last inbound: ${m.lastInboundAt || "UNKNOWN"}
Last meaningful interaction: ${m.lastMeaningfulInteractionAt || "UNKNOWN"}
Days since meaningful interaction: ${m.daysSinceMeaningfulInteraction ?? "UNKNOWN"}
Recorded outbound count: ${m.outboundCount}
Recorded follow-up count: ${m.followUpCount}
Audit delivered according to CRM stage: ${m.auditDelivered ? "YES" : "NO / NOT ESTABLISHED"}
Meeting booked according to CRM: ${m.meetingBooked ? "YES" : "NO"}
Proposal sent according to CRM stage: ${m.proposalSent ? "YES" : "NO / NOT ESTABLISHED"}

ROLLING RELATIONSHIP SUMMARY (derived at retrieval; source records remain authoritative):
${m.rollingSummary.map(line => `- ${line}`).join("\n")}

STRUCTURED CONVERSATION SIGNALS (interpretations linked to original message evidence):
${signalLines.length ? signalLines.join("\n") : "No explicit request, question, objection, agreement or commitment signals detected."}

POSSIBLE COMMITMENTS (observations only; verify before claiming fulfilled/outstanding):
${commitmentLines.length ? commitmentLines.join("\n") : "None detected from explicit outbound wording."}

FOUNDER-RECORDED MEMORY:
${noteLines.length ? noteLines.join("\n") : "No additional founder memory notes recorded."}

CHRONOLOGICAL MESSAGE EVIDENCE (timestamps and source IDs are authoritative; latest 40 shown):
${eventLines.length ? eventLines.join("\n") : "No timestamped thread events found."}

MANDATORY MEMORY RULES:
- Treat the original CRM conversation and message records as the source of truth.
- Relationship classification is not reset to COLD merely because a lead is old or silent; previously engaged inactive relationships become DORMANT, retaining their underlying relationship classification.
- A long time gap must be acknowledged naturally when relevant; never call old contact recent.
- Do not claim a deliverable or promise is outstanding merely because it appears in an old message. Verify subsequent events and CRM stage.
- Possible commitments above are observations, not proof of non-delivery.
- Do not claim an audit, meeting or proposal occurred unless the CRM stage or source records establish it.
- Cite no fact in outward-facing copy that is not supported by CRM evidence or a verified research source.
- If elapsed time is UNKNOWN, do not describe the interaction as recent, stale, or months ago. Flag the missing timeline for founder review before sending a time-sensitive follow-up.\n- If history is incomplete or conflicting, flag the uncertainty instead of inventing context.
=== END HARRY MEMORY ===`;
}
