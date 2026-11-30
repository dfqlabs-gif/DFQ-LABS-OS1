import test from "node:test";
import assert from "node:assert/strict";
import type { Lead } from "../types";
import { buildHarryMemory, buildHarryMemoryContext } from "./harryMemory";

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
  assert.equal(memory.relationship, "WARM");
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
