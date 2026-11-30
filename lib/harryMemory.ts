import type { Lead } from "../types";
import { conversationEventId } from "./conversationEvents";

export type HarryRelationship =
  | "COLD" | "CONTACTED" | "WARM" | "ESTABLISHED" | "COMMERCIAL"
  | "DORMANT" | "NURTURE" | "CLOSED_WON" | "CLOSED_LOST";
export type HarryTemporalStatus = "RECENT" | "DEVELOPING" | "STALE" | "DORMANT" | "LONG_DORMANT";
export type HarryEvidence = "VERIFIED_FACT" | "REASONABLE_OBSERVATION" | "UNKNOWN";

export interface HarryMemoryNote {
  id: string;
  content: string;
  category: "CONTEXT" | "COMMITMENT" | "OBJECTION" | "PREFERENCE" | "CORRECTION";
  evidence: HarryEvidence;
  source: string;
  createdAt: string;
  createdBy: string;
}
export interface HarryMemory {
  version: 1;
  relationshipOverride?: HarryRelationship;
  notes: HarryMemoryNote[];
  updatedAt: string;
}
export interface HarryMemorySnapshot {
  relationship: HarryRelationship;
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
  events: Array<{ id: string; at: string; direction: string; label: string; text: string }>;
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
  if (days === null || days <= 7) return "RECENT";
  if (days <= 21) return "DEVELOPING";
  if (days <= 45) return "STALE";
  if (days <= 90) return "DORMANT";
  return "LONG_DORMANT";
}

function classifyRelationship(lead: Lead, inboundCount: number, meaningfulCount: number): HarryRelationship {
  if (lead.status === "Closed") return "CLOSED_WON";
  if (lead.status === "Lost") return "CLOSED_LOST";
  if (lead.harryMemory?.relationshipOverride) return lead.harryMemory.relationshipOverride;
  if (["Audit Requested", "Audit Delivered", "Value Given", "Discovery Call Booked", "Discovery Call Done", "Proposal Sent"].includes(lead.status)) return "COMMERCIAL";
  if (meaningfulCount >= 5 || (inboundCount >= 2 && meaningfulCount >= 3)) return "ESTABLISHED";
  if (inboundCount > 0) return "WARM";
  if ((lead.outboundMessages || []).some(m => m.status === "SENT") || !!lead.dmText || lead.status !== "New") return "CONTACTED";
  return "COLD";
}

export function buildHarryMemory(lead: Lead, now = new Date()): HarryMemorySnapshot {
  const nowMs = now.getTime();
  const events = (lead.conversationLog || [])
    .filter(e => e.type === "dm" || e.type === "reply")
    .filter(e => e.status !== "reversed")
    .map(e => ({
      id: conversationEventId(e), at: e.ts,
      direction: e.direction || (e.type === "reply" ? "inbound" : "outbound"),
      label: e.label || e.type, text: e.text || "",
    }))
    .filter(e => dateMs(e.at) !== null)
    .sort((a, b) => (dateMs(a.at) || 0) - (dateMs(b.at) || 0));

  const outboundRecords = (lead.outboundMessages || []).filter(m => m.status === "SENT" && dateMs(m.sentAt));
  const firstContact = [
    dateMs(lead.dateAdded), ...events.map(e => dateMs(e.at)),
    ...outboundRecords.map(m => dateMs(m.sentAt)),
  ].filter((x): x is number => x !== null).sort((a, b) => a - b)[0] ?? null;
  const outboundTimes = [
    ...events.filter(e => e.direction === "outbound").map(e => dateMs(e.at)),
    ...outboundRecords.map(m => dateMs(m.sentAt)),
    dateMs(lead.lastContacted),
  ].filter((x): x is number => x !== null);
  const inboundTimes = events.filter(e => e.direction === "inbound").map(e => dateMs(e.at)).filter((x): x is number => x !== null);
  const meaningfulTimes = [...outboundTimes, ...inboundTimes, dateMs(lead.lastMeaningfulTouchpoint)]
    .filter((x): x is number => x !== null);
  const lastOutbound = outboundTimes.length ? Math.max(...outboundTimes) : null;
  const lastInbound = inboundTimes.length ? Math.max(...inboundTimes) : null;
  const lastMeaningful = meaningfulTimes.length ? Math.max(...meaningfulTimes) : null;
  const elapsed = lastMeaningful === null ? null : daysBetween(lastMeaningful, nowMs);
  const inboundCount = inboundTimes.length + (lead.prospectInitialResponse ? 1 : 0);
  const meaningfulCount = events.length + (lead.dmText ? 1 : 0) + (lead.prospectInitialResponse ? 1 : 0);
  const commitments = events.filter(e =>
    e.direction === "outbound" &&
    /\b(i('ll| will) send|i('ll| will) share|i('ll| will) prepare|i('ll| will) put together|i('ll| will) get back|we('ll| will) send|we('ll| will) share)\b/i.test(e.text)
  ).map(e => ({ text: e.text.slice(0, 500), sourceId: e.id, at: e.at, confidence: "REASONABLE_OBSERVATION" as const }));

  return {
    relationship: classifyRelationship(lead, inboundCount, meaningfulCount),
    temporalStatus: temporal(elapsed),
    firstContactAt: iso(firstContact),
    lastOutboundAt: iso(lastOutbound),
    lastInboundAt: iso(lastInbound),
    lastMeaningfulInteractionAt: iso(lastMeaningful),
    daysSinceMeaningfulInteraction: elapsed,
    outboundCount: outboundRecords.length || events.filter(e => e.direction === "outbound").length,
    followUpCount: Math.max(0, lead.followUpCount || 0),
    auditDelivered: ["Audit Delivered", "Value Given", "Discovery Call Booked", "Discovery Call Done", "Proposal Sent", "Closed"].includes(lead.status),
    meetingBooked: !!lead.meetingScheduledAt || ["Discovery Call Booked", "Discovery Call Done", "Proposal Sent", "Closed"].includes(lead.status),
    proposalSent: ["Proposal Sent", "Closed"].includes(lead.status),
    commitments,
    events,
    notes: lead.harryMemory?.notes || [],
  };
}

/** Compact, source-aware memory injected into the single shared AI context. */
export function buildHarryMemoryContext(lead: Lead, now = new Date()): string {
  const m = buildHarryMemory(lead, now);
  const eventLines = m.events.slice(-40).map(e =>
    `[${e.at} | ${e.direction} | source:${e.id}] ${e.label}: ${e.text}`
  );
  const noteLines = m.notes.map(n =>
    `[${n.evidence} | ${n.category} | source:${n.source} | ${n.createdAt}] ${n.content}`
  );
  const commitmentLines = m.commitments.map(c =>
    `[REASONABLE_OBSERVATION | source:${c.sourceId} | ${c.at}] Possible promise: ${c.text}`
  );
  return `=== HARRY PERSISTENT PROSPECT MEMORY (derived from saved OS1 CRM records) ===
Relationship: ${m.relationship}
Elapsed-time classification: ${m.temporalStatus}
First contact: ${m.firstContactAt || "UNKNOWN"}
Last outbound: ${m.lastOutboundAt || "UNKNOWN"}
Last inbound: ${m.lastInboundAt || "UNKNOWN"}
Last meaningful interaction: ${m.lastMeaningfulInteractionAt || "UNKNOWN"}
Days since meaningful interaction: ${m.daysSinceMeaningfulInteraction ?? "UNKNOWN"}
Recorded outbound count: ${m.outboundCount}
Recorded follow-up count: ${m.followUpCount}
Audit delivered according to CRM stage: ${m.auditDelivered ? "YES" : "NO / NOT ESTABLISHED"}
Meeting booked according to CRM: ${m.meetingBooked ? "YES" : "NO"}
Proposal sent according to CRM stage: ${m.proposalSent ? "YES" : "NO / NOT ESTABLISHED"}

POSSIBLE COMMITMENTS (observations only; verify before claiming fulfilled/outstanding):
${commitmentLines.length ? commitmentLines.join("\n") : "None detected from explicit outbound wording."}

FOUNDER-RECORDED MEMORY:
${noteLines.length ? noteLines.join("\n") : "No additional founder memory notes recorded."}

CHRONOLOGICAL MESSAGE EVIDENCE (timestamps and source IDs are authoritative):
${eventLines.length ? eventLines.join("\n") : "No timestamped thread events found."}

MANDATORY MEMORY RULES:
- Treat the original CRM conversation and message records as the source of truth.
- Relationship classification is not reset to COLD merely because a lead is old or silent.
- A long time gap must be acknowledged naturally when relevant; never call old contact recent.
- Do not claim a deliverable or promise is outstanding merely because it appears in an old message. Verify subsequent events and CRM stage.
- Possible commitments above are observations, not proof of non-delivery.
- Do not claim an audit, meeting or proposal occurred unless the CRM stage or source records establish it.
- Cite no fact in outward-facing copy that is not supported by CRM evidence or a verified research source.
- If history is incomplete or conflicting, flag the uncertainty instead of inventing context.
=== END HARRY MEMORY ===`;
}
