export interface OutboundPolicyContext {
  messageType?: string;
  actionType?: string;
  explicitProspectRequest?: boolean;
  prospectRequestEvidence?: string;
  breakdownOfferAllowed?: boolean;
}
export interface OutboundPolicyResult { allowed: boolean; violations: string[]; reason: string; }

const FORBIDDEN_PATTERNS: Array<[string, RegExp]> = [
  ["audit/review offer", /\b(?:free\s+)?(?:quick\s+)?(?:two[- ]minute|2[- ]minute|short|complimentary|strategic|content|page|profile)?\s*(?:audit|review)\b/i],
  ["breakdown offer", /\b(?:quick\s+)?breakdown\b/i],
  ["permission ask", /\b(?:would you like|would you be interested|can i|may i|shall i|should i|do you want me to|want me to|if you(?:\x27d| would) like|if you want|would it help if|would it be useful to|are you open to|would you be open to|can i share|may i share)\b/i],
  ["sales pitch", /\b(?:our services|our service|our agency|our team|our solutions|we offer|we provide|we help|we work with|we specialise|we specialize|we partner with|work with us|hire us|our package|our packages|book a call|schedule a call|consultation|proposal)\b/i],
  ["call to action", /\b(?:let me know|reply (?:here|to this)|dm me|message me|contact me|reach out|send me a message|feel free to|click the link|visit our website)\b/i],
];
const QUESTION_END = /\?\s*$/;
const LINK = /https?:\/\//i;

/** Final outbound gate. A prospect-requested commitment is allowed only when its evidence is explicitly recorded in metadata. */
export function validateOutboundPolicy(message: string, context: OutboundPolicyContext = {}): OutboundPolicyResult {
  const value = String(message || "").trim();
  const violations = FORBIDDEN_PATTERNS.filter(([, pattern]) => pattern.test(value)).map(([label]) => label);
  const isValue = context.messageType === "VALUE_DM" || context.actionType === "value_dm";
  const neutralBreakdownOffer=context.breakdownOfferAllowed===true&&!isValue&&/\bbreakdown\b/i.test(value)&&/\b(?:i can|happy to)\s+(?:send|share|forward)\b/i.test(value)&&!/\b(?:2[- ]minute|two[- ]minute|quick|in \d+ minutes?|within \d+|shortly|today|tomorrow|ready|prepared already)\b/i.test(value)&&!/\b(?:audit|review|consultation|call|proposal|our services|book)\b/i.test(value);
  if(neutralBreakdownOffer)for(const allowed of ["breakdown offer","permission ask"]){const index=violations.indexOf(allowed);if(index>=0)violations.splice(index,1);}
  if (isValue && QUESTION_END.test(value)) violations.push("question/CTA ending");
  if (isValue && LINK.test(value)) violations.push("unsolicited link");
  const exception = context.explicitProspectRequest === true && String(context.prospectRequestEvidence || "").trim().length >= 12;
  if (exception && !isValue) {
    // A real request permits acknowledging the commitment, not falsely claiming a deliverable is ready or sent.
    const safeCommitment = /\b(?:i(?:'ll| will) (?:put|prepare|compile|work on) (?:that|the) (?:breakdown|audit)|i can send (?:that|the) (?:breakdown|audit)|happy to send (?:that|the) (?:breakdown|audit))\b/i.test(value);
    const falseReadiness = /\b(?:ready|prepared already|completed|finished|here is|attached|the link|shortly|within \d+|in \d+ minutes?|today|tomorrow)\b/i.test(value);
    const allowedCommitmentOnly = violations.every(v => v === "audit/review offer" || v === "breakdown offer");
    if (allowedCommitmentOnly && safeCommitment && !falseReadiness) return { allowed: true, violations: [], reason: "Explicit prospect-requested commitment acknowledged without false readiness or timing claims." };
  }
  return violations.length
    ? { allowed: false, violations, reason: "Outbound policy blocked: " + violations.join(", ") + "." }
    : { allowed: true, violations: [], reason: "Passed outbound policy." };
}
