import test from "node:test";
import assert from "node:assert/strict";
import { parseManagerIntent } from "./managerIntent.js";

test("value-first request takes precedence over generic find/scout wording", () => {
  assert.deepEqual(parseManagerIntent("Find specific gaps on their page and offer one useful piece of advice"), { kind: "value_nurture", count: 10 });
});

test("30 DMs parses the requested count and value-first intent", () => {
  assert.deepEqual(parseManagerIntent("We need to send out 30 DMs today aimed at providing value and building the relationship"), { kind: "value_nurture", count: 30 });
});

test("only explicit new-lead sourcing invokes Scout", () => {
  assert.deepEqual(parseManagerIntent("Find new leads in Abuja"), { kind: "scout", city: "Abuja" });
});

test("ordinary nurture requests remain follow-up requests", () => {
  assert.deepEqual(parseManagerIntent("Follow up with 12 prospects"), { kind: "follow_up", count: 12 });
});

test("founder can reset only named agent circuit breakers", () => {
  assert.deepEqual(parseManagerIntent("/reset writer"), { kind: "reset", agent: "writer" });
});
