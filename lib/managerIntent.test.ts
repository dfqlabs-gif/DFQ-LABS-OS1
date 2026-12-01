import test from "node:test";
import assert from "node:assert/strict";
import { parseManagerIntent } from "./managerIntent.js";
import { reconnectBackoffMs } from "./whatsappBridge.js";

test("value-first page-gap requests do not invoke Scout", () => {
  assert.deepEqual(parseManagerIntent("Find specific gaps on their page and offer one useful piece of advice"), { kind: "value_nurture", count: 10 });
});
test("30 DMs parses the requested count", () => {
  assert.deepEqual(parseManagerIntent("We need to send out 30 DMs today aimed at providing value and building the relationship"), { kind: "value_nurture", count: 30 });
});
test("only explicit new-lead sourcing invokes Scout", () => {
  assert.deepEqual(parseManagerIntent("Find new leads in Abuja"), { kind: "scout", city: "Abuja" });
});
test("follow-up intent remains distinct", () => {
  assert.deepEqual(parseManagerIntent("Follow up with 12 prospects"), { kind: "follow_up", count: 12 });
});
test("founder can reset a named agent breaker", () => {
  assert.deepEqual(parseManagerIntent("/reset writer"), { kind: "reset", agent: "writer" });
});

test("draft follow-up requests are routed to the follow-up workflow", () => {
  assert.deepEqual(parseManagerIntent("Let's craft some follow ups for these ones"), { kind: "follow_up", count: 10, useLastSuggestedCohort: true });
  assert.deepEqual(parseManagerIntent("Draft the DMs for approval"), { kind: "follow_up", count: 10 });
});

test("stalled pipeline value-DM request preserves requested count", () => {
  assert.deepEqual(parseManagerIntent("Find 5 leads in our pipeline that has been stalled and generate high converting value dms"), { kind: "value_nurture", count: 5 });
});

test("review queue requests are routed without drafting", () => {
  assert.deepEqual(parseManagerIntent("Show pending drafts for approval"), { kind: "review_queue" });
});

test("ambiguous text approval never authorizes an item", () => {
  assert.deepEqual(parseManagerIntent("Approved"), { kind: "ambiguous_approval" });
  assert.deepEqual(parseManagerIntent("Go ahead"), { kind: "ambiguous_approval" });
});

test("spaced LinkedIn wording is routed to the LinkedIn writer", () => {
  assert.deepEqual(parseManagerIntent("Draft the linked in post for today"), { kind: "linkedin", topic: undefined });
});


test("suggested outreach list requests route deterministically", () => {
  assert.deepEqual(parseManagerIntent("Who's on the list to reach out to this morning"), { kind: "outreach_list" });
  assert.deepEqual(parseManagerIntent("Who should we follow up with"), { kind: "outreach_list" });
});
test("follow-up requests referring to suggested leads reuse the last suggested cohort", () => {
  assert.deepEqual(parseManagerIntent("Draft the 4 follow ups for these leads you suggested"), { kind: "follow_up", count: 4, useLastSuggestedCohort: true });
  assert.deepEqual(parseManagerIntent("Draft the follow ups for the above leads"), { kind: "follow_up", count: 10, useLastSuggestedCohort: true });
});

test("WhatsApp reconnect backoff grows for flapping connections and caps safely", () => {
  assert.equal(reconnectBackoffMs(1, 0), 5000);
  assert.equal(reconnectBackoffMs(2, 0), 10000);
  assert.equal(reconnectBackoffMs(3, 0), 20000);
  assert.equal(reconnectBackoffMs(4, 0), 40000);
  assert.equal(reconnectBackoffMs(5, 0), 60000);
  assert.equal(reconnectBackoffMs(20, 1499), 61499);
});
