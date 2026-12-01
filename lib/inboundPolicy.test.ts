import test from "node:test";
import assert from "node:assert/strict";
import { isRoutineInboundFaq, isSafeInboundAutoReply, isSafeUnknownContactAcknowledgement } from "./inboundPolicy";

test("routine factual FAQ questions are eligible for knowledge-grounded auto-reply", () => {
  assert.equal(isRoutineInboundFaq("What services do you offer?"), true);
  assert.equal(isRoutineInboundFaq("What does the audit cover?"), true);
  assert.equal(isRoutineInboundFaq("Where are you based?"), true);
});

test("commercial, sensitive and ambiguous inbound messages require founder review", () => {
  assert.equal(isRoutineInboundFaq("How much does your audit cost?"), false);
  assert.equal(isRoutineInboundFaq("Can you send us a proposal?"), false);
  assert.equal(isRoutineInboundFaq("I want to book a meeting."), false);
  assert.equal(isRoutineInboundFaq("Stop messaging me."), false);
  assert.equal(isRoutineInboundFaq("We are interested."), false);
  assert.equal(isRoutineInboundFaq("Hi"), false);
});

test("FAQ classifier rejects oversized or empty messages", () => {
  assert.equal(isRoutineInboundFaq(""), false);
  assert.equal(isRoutineInboundFaq("x".repeat(701)), false);
});

test("safe conversational inbound messages are eligible for contextual replies", () => {
  assert.equal(isSafeInboundAutoReply("Thanks, I appreciate this."), true);
  assert.equal(isSafeInboundAutoReply("We are interested. Please tell me more."), true);
  assert.equal(isSafeInboundAutoReply("What services do you offer?"), true);
  assert.equal(isSafeInboundAutoReply("Tell me more about this."), true);
});
test("commercial, sensitive and opt-out messages require founder review", () => {
  assert.equal(isSafeInboundAutoReply("How much does it cost?"), false);
  assert.equal(isSafeInboundAutoReply("Please send a proposal."), false);
  assert.equal(isSafeInboundAutoReply("Stop messaging me."), false);
  assert.equal(isSafeInboundAutoReply("I have a complaint."), false);
  assert.equal(isSafeInboundAutoReply("I need to speak to a human agent."), false);
  assert.equal(isSafeInboundAutoReply("Can we schedule a call tomorrow?"), false);
  assert.equal(isSafeInboundAutoReply("How did you get my number?"), false);
  assert.equal(isSafeInboundAutoReply("Can you explain the legal structure of this investment?"), false);
});

test("unknown-contact acknowledgement allows only short neutral greetings and interest", () => {
  assert.equal(isSafeUnknownContactAcknowledgement("Hello"), true);
  assert.equal(isSafeUnknownContactAcknowledgement("Good morning!"), true);
  assert.equal(isSafeUnknownContactAcknowledgement("I'm interested."), true);
  assert.equal(isSafeUnknownContactAcknowledgement("How much does it cost?"), false);
  assert.equal(isSafeUnknownContactAcknowledgement("Please send a proposal"), false);
  assert.equal(isSafeUnknownContactAcknowledgement("Stop"), false);
  assert.equal(isSafeUnknownContactAcknowledgement("Can we book a meeting?"), false);
  assert.equal(isSafeUnknownContactAcknowledgement("x".repeat(81)), false);
  assert.equal(isSafeUnknownContactAcknowledgement(""), false);
});
