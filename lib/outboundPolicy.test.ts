import assert from "node:assert/strict";
import test from "node:test";
import { validateOutboundPolicy } from "./outboundPolicy.js";

test("blocks audit and breakdown offers, permission asks, pitches and CTAs", () => {
  for (const text of [
    "I can do a two-minute quick audit of your page.",
    "Would you like me to send a breakdown?",
    "Can I share a short review?",
    "If you\'d like, I can prepare a quick review.",
    "We help developers attract more qualified buyers.",
    "Would you be interested in a call?",
    "Our services help developers attract more buyers.",
    "Book a call to discuss this.",
    "Let me know if you want more information.",
  ]) assert.equal(validateOutboundPolicy(text, { messageType: "VALUE_DM" }).allowed, false, text);
});
test("allows evidence-led value without CTA", () => {
  assert.equal(validateOutboundPolicy("Your project page lists amenities but does not show dated construction updates. Add a monthly progress note beside each project so buyers can assess delivery evidence before enquiring.", { messageType: "VALUE_DM" }).allowed, true);
});
test("a documented prospect request permits fulfilment language, not sales", () => {
  assert.equal(validateOutboundPolicy("As requested, I'll put that breakdown together and send it over.", { messageType: "FOLLOW_UP", explicitProspectRequest: true, prospectRequestEvidence: "Prospect asked us to send the audit in WhatsApp on 28 November." }).allowed, true);
  assert.equal(validateOutboundPolicy("As requested, here is the audit. Book a call to buy our package.", { messageType: "FOLLOW_UP", explicitProspectRequest: true, prospectRequestEvidence: "Prospect asked us to send the audit in WhatsApp on 28 November." }).allowed, false);
});

test("allows neutral offer to send a previously discussed breakdown without timing promise",()=>{const r=validateOutboundPolicy("I can send that breakdown over if you haven't seen it yet.",{messageType:"FOLLOW_UP",actionType:"follow_up",breakdownOfferAllowed:true});assert.equal(r.allowed,true);});
test("blocks arbitrary timing and false readiness claims",()=>{assert.equal(validateOutboundPolicy("I can send that 2-minute breakdown over if you haven't seen it yet.",{messageType:"FOLLOW_UP",actionType:"follow_up",breakdownOfferAllowed:true}).allowed,false);assert.equal(validateOutboundPolicy("I have the breakdown ready and can send it now.",{messageType:"FOLLOW_UP",actionType:"follow_up",breakdownOfferAllowed:true}).allowed,false);});
