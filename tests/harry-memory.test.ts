import test from "node:test";
import assert from "node:assert/strict";
import type { Lead } from "../types.js";
import { buildHarryMemory, buildHarryMemoryContext, mergeHarryMemory } from "../lib/harryMemory.js";
import { runSalesBrainWithGenerator } from "../salesBrain.js";

const base = (overrides: Partial<Lead> = {}): Lead => ({
  id: "lead-1", name: "Gideon", company: "Zaravani", source: "manual",
  clientType: "Real Estate Developer", service: "Growth", status: "Replied",
  priority: "High", assignedTo: "Alex", notes: "", dmText: "Hello",
  prospectInitialResponse: "Sure, send it", prospectLatestResponse: "",
  conversationLog: [], nextAction: "", nextActionDate: "", dateAdded: "2026-06-01",
  lastContacted: "", lastMeaningfulTouchpoint: "", awaitingReplySince: "",
  meetingScheduledAt: "", meetingPrepNote: "", followUpCount: 2, weekAdded: "",
  completedFollowUps: [], betaCandidate: false, autoFollowUpDate: null,
  autoFollowUpReason: "", ...overrides,
});

test("recognises previous engagement rather than treating silence as cold", () => {
  const lead = base({ conversationLog: [
    { id: "a", ts: "2026-06-02T10:00:00Z", type: "reply", direction: "inbound", label: "Reply", text: "Let's meet", by: "Gideon" },
    { id: "b", ts: "2026-06-03T10:00:00Z", type: "dm", direction: "outbound", label: "Message", text: "I'll send the strategy", by: "Alex" },
    { id: "c", ts: "2026-06-04T10:00:00Z", type: "reply", direction: "inbound", label: "Reply", text: "Thanks", by: "Gideon" },
  ] });
  assert.notEqual(buildHarryMemory(lead, new Date("2026-11-30T00:00:00Z")).relationship, "COLD");
});

test("recognises a 120-day gap without erasing the relationship", () => {
  const lead = base({ status: "Replied", conversationLog: [
    { id: "a", ts: "2026-08-02T10:00:00Z", type: "reply", direction: "inbound", label: "Reply", text: "Let's talk", by: "Prospect" },
  ] });
  const memory = buildHarryMemory(lead, new Date("2026-11-30T10:00:00Z"));
  assert.equal(memory.temporalStatus, "LONG_DORMANT");
  assert.equal(memory.underlyingRelationship, "WARM");
  assert.equal(memory.relationship, "DORMANT");
});

test("retains source references in memory context", () => {
  const lead = base({ conversationLog: [
    { id: "event-42", ts: "2026-11-01T10:00:00Z", type: "reply", direction: "inbound", label: "Reply", text: "Please send the proposal", by: "Prospect" },
  ] });
  const context = buildHarryMemoryContext(lead, new Date("2026-11-30T10:00:00Z"));
  assert.match(context, /source:event-42/);
  assert.match(context, /Please send the proposal/);
});

test("respects founder relationship correction", () => {
  const lead = base({ harryMemory: { version: 1, relationshipOverride: "ESTABLISHED", notes: [], updatedAt: "2026-11-30T00:00:00Z" } });
  assert.equal(buildHarryMemory(lead).relationship, "ESTABLISHED");
});

test("recognises completed audit stage", () => {
  const lead = base({ status: "Audit Delivered" });
  assert.equal(buildHarryMemory(lead).auditDelivered, true);
  assert.match(buildHarryMemoryContext(lead), /Audit delivered according to CRM stage: YES/);
});

test("does not invent elapsed time when there is no timestamped interaction", () => {
  const lead = base({ dateAdded: "2026-01-01", dmText: "Opening message" });
  const memory = buildHarryMemory(lead, new Date("2026-11-30T10:00:00Z"));
  assert.equal(memory.firstContactAt, null);
  assert.equal(memory.temporalStatus, "UNKNOWN");
  assert.equal(memory.daysSinceMeaningfulInteraction, null);
});

test("uses sent outbound records when their thread event is absent", () => {
  const lead = base({
    conversationLog: [],
    outboundMessages: [{
      id: "om-1", leadId: "lead-1", userId: "alex", messageType: "FOLLOW_UP",
      messageText: "Following up on our discussion", status: "SENT",
      generatedAt: "2026-10-01T09:00:00Z", sentAt: "2026-10-01T10:00:00Z",
      source: "test",
    }],
  });
  const memory = buildHarryMemory(lead, new Date("2026-11-30T10:00:00Z"));
  assert.equal(memory.firstContactAt, "2026-10-01T10:00:00.000Z");
  assert.equal(memory.lastOutboundAt, "2026-10-01T10:00:00.000Z");
  assert.equal(memory.outboundCount, 1);
  assert.equal(memory.temporalStatus, "DORMANT");
});

test("does not double-count outbound record and linked conversation event", () => {
  const lead = base({
    conversationLog: [{
      id: "outbound-om-1", outboundId: "om-1", ts: "2026-10-01T10:00:00Z",
      type: "dm", direction: "outbound", label: "Sent", text: "Hello", by: "Alex",
    }],
    outboundMessages: [{
      id: "om-1", leadId: "lead-1", userId: "alex", messageType: "FOLLOW_UP",
      messageText: "Hello", status: "SENT", generatedAt: "2026-10-01T09:00:00Z",
      sentAt: "2026-10-01T10:00:00Z", source: "test",
    }],
  });
  assert.equal(buildHarryMemory(lead).outboundCount, 1);
});

test("founder can record a commitment as fulfilled without changing the original conversation", () => {
  const lead = base({
    harryMemory: {
      version: 1,
      notes: [{
        id: "commit-1", content: "Send the revised proposal", category: "COMMITMENT",
        evidence: "VERIFIED_FACT", source: "Founder-entered CRM memory note",
        status: "FULFILLED", createdAt: "2026-11-01T10:00:00Z", createdBy: "Founder",
      }],
      updatedAt: "2026-11-02T10:00:00Z",
    },
  });
  const memory = buildHarryMemory(lead);
  assert.equal(memory.notes[0].status, "FULFILLED");
  assert.equal(memory.rollingSummary.some(line => line.includes("Founder-tracked open commitments")), false);
});

test("stale lead saves cannot erase founder memory; edits update notes by stable ID", () => {
  const original = {
    version: 1 as const,
    relationshipOverride: "ESTABLISHED" as const,
    notes: [{
      id: "note-1", content: "Gideon praised the strategy", category: "CONTEXT" as const,
      evidence: "VERIFIED_FACT" as const, source: "Founder note",
      createdAt: "2026-07-24T10:00:00Z", createdBy: "Founder",
    }],
    updatedAt: "2026-07-24T10:00:00Z",
  };
  assert.equal(mergeHarryMemory(original, undefined), original);
  const edited = mergeHarryMemory(original, {
    version: 1,
    notes: [{ ...original.notes[0], status: "FULFILLED", content: "Gideon praised the strategy document" }],
    updatedAt: "2026-11-30T10:00:00Z",
  })!;
  assert.equal(edited.relationshipOverride, "ESTABLISHED");
  assert.equal(edited.notes.length, 1);
  assert.equal(edited.notes[0].status, "FULFILLED");
  assert.equal(edited.notes[0].content, "Gideon praised the strategy document");
});

test("founder can explicitly clear a prior relationship override", () => {
  const current = {
    version: 1 as const, relationshipOverride: "ESTABLISHED" as const,
    notes: [], updatedAt: "2026-11-01T00:00:00Z",
  };
  const updated = mergeHarryMemory(current, {
    version: 1, relationshipOverride: null, notes: [], updatedAt: "2026-11-30T00:00:00Z",
  });
  assert.equal(updated?.relationshipOverride, null);
});

test("flags non-new leads for founder review when meaningful timestamps are unavailable", () => {
  const lead = base({
    status: "Replied",
    dmText: "Previous outreach",
    prospectInitialResponse: "Thanks for reaching out",
    conversationLog: [],
    lastContacted: "",
    lastMeaningfulTouchpoint: "",
  });
  const memory = buildHarryMemory(lead);
  assert.equal(memory.temporalStatus, "UNKNOWN");
  assert.equal(memory.requiresFounderReview, true);
  assert.match(buildHarryMemoryContext(lead), /Founder review required: YES/);
});

test("Sales Brain blocks outbound drafts when an engaged lead has no reliable timeline", async () => {
  const lead: Lead = {
    ...base(), status: "Replied", lastContacted: "", lastMeaningfulTouchpoint: "",
    conversationLog: [], outboundMessages: [],
  };
  let generated = false;
  await assert.rejects(
    runSalesBrainWithGenerator(lead, { requestedMessageType: "FOLLOW_UP" }, async () => {
      generated = true;
      return JSON.stringify({ message: "This should never be generated." });
    }),
    /founder timeline review/i,
  );
  assert.equal(generated, false);
});

test("extracts prospect requests, objections, agreements and DFQLABS promises with source IDs", () => {
  const lead = base({
    conversationLog: [
      { id: "req-1", ts: "2026-11-01T10:00:00Z", type: "reply", direction: "inbound", label: "Reply", text: "Could you send the title documents?", by: "Prospect" },
      { id: "obj-1", ts: "2026-11-02T10:00:00Z", type: "reply", direction: "inbound", label: "Reply", text: "We are concerned about the budget.", by: "Prospect" },
      { id: "agree-1", ts: "2026-11-03T10:00:00Z", type: "reply", direction: "inbound", label: "Reply", text: "Yes, let's talk.", by: "Prospect" },
      { id: "price-q", ts: "2026-11-04T12:00:00Z", type: "reply", direction: "inbound", label: "Reply", text: "What is the price?", by: "Prospect" },
      { id: "promise-1", ts: "2026-11-05T10:00:00Z", type: "dm", direction: "outbound", label: "Message", text: "I'll send the strategy breakdown tomorrow.", by: "Alex" },
    ],
  });
  const memory = buildHarryMemory(lead);
  assert.deepEqual(memory.signals.map(signal => signal.category), [
    "PROSPECT_REQUEST", "PROSPECT_OBJECTION", "PROSPECT_AGREEMENT", "PROSPECT_QUESTION", "DFQLABS_COMMITMENT",
  ]);
  assert.deepEqual(memory.signals.map(signal => signal.sourceId), ["req-1", "obj-1", "agree-1", "price-q", "promise-1"]);
  assert.match(buildHarryMemoryContext(lead), /source:req-1/);
});

test("flags a lead with an old outreach anchor even if its CRM stage says New", () => {
  const lead = base({
    status: "New",
    dmText: "An earlier outbound message",
    prospectInitialResponse: "",
    prospectLatestResponse: "",
    conversationLog: [],
    outboundMessages: [],
    lastContacted: "",
    lastMeaningfulTouchpoint: "",
  });
  const memory = buildHarryMemory(lead);
  assert.equal(memory.requiresFounderReview, true);
  assert.equal(memory.temporalStatus, "UNKNOWN");
});
