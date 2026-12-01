import test from "node:test";
import assert from "node:assert/strict";
import { WHATSAPP_MIN_INTERVAL_MS, WHATSAPP_MIN_INTERVAL_SECONDS, WHATSAPP_DISPATCH_LEASE_SECONDS, WHATSAPP_LEASE_HEARTBEAT_MS, getWhatsAppDispatchWaitMs, isWhatsAppDispatchAllowed } from "./whatsappRateLimit.js";

test("global WhatsApp interval is exactly 180 seconds", () => {
  assert.equal(WHATSAPP_MIN_INTERVAL_MS, 180000);
});
test("dispatch is blocked until the full 180-second interval has elapsed", () => {
  const sentAt = Date.parse("2026-11-30T10:00:00.000Z");
  const next = new Date(sentAt + WHATSAPP_MIN_INTERVAL_MS).toISOString();
  assert.equal(getWhatsAppDispatchWaitMs(next, sentAt + 179999), 1);
  assert.equal(isWhatsAppDispatchAllowed(next, sentAt + 179999), false);
  assert.equal(getWhatsAppDispatchWaitMs(next, sentAt + 180000), 0);
  assert.equal(isWhatsAppDispatchAllowed(next, sentAt + 180000), true);
});
test("invalid persisted cooldown timestamps fail closed", () => {
  assert.equal(isWhatsAppDispatchAllowed("not-a-date", Date.now()), false);
  assert.equal(getWhatsAppDispatchWaitMs(null, Date.now()), 0);
});

test("crash-safe dispatch lease exceeds the required inter-message interval",()=>{assert.equal(WHATSAPP_DISPATCH_LEASE_SECONDS>=WHATSAPP_MIN_INTERVAL_SECONDS+30,true);assert.equal(WHATSAPP_LEASE_HEARTBEAT_MS,30000);});
