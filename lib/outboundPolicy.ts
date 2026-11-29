export interface OutboundPolicyContext {
  messageType?: string;
  actionType?: string;
  explicitProspectRequest?: boolean;
  prospectRequestEvidence?: string;
}
export interface OutboundPolicyResult { allowed: boolean; violations: string[]; reason: string; }

const FORBIDDEN_PATTERNS: Array<[string, RegExp]> = [
  ["audit offer", /\b(?:free\s+)?(?:quick\s+)?(?:two[- ]minute|2[- ]minute|short|complimentary|strategic|content|page|profile)?\s*audit\b/i],
  ["breakdown offer", /\b(?:quick\s+)?breakdown\b/i],
  ["permission ask", /\b(?:would you like|can i send|may i send|shall i send|would it help if|are you open to|would you be open to|can i share|may i share)\b/i],
  ["sales pitch", /\b(?:our services|our agency|we offer|we help brands|work with us|hire us|our package|our packages|book a call|schedule a call|consultation|proposal)\b/i],
  ["call to action", /\b(?:let me know if|reply (?:here|to this)|dm me|contact me|reach out|send me a message|click the link|visit our website)\b/i],
];
const QUESTION_END = /\?\s*$/;
const LINK = /https?:\/\//i;

/** Final outbound gate. A prospect-requested commitment is allowed only when its evidence is explicitly recorded in metadata. */
export function validateOutboundPolicy(message: string, context: OutboundPolicyContext = {}): OutboundPolicyResult {
  const value = String(message || "").trim();
  const violations = FORBIDDEN_PATTERNS.filter(([, pattern]) => pattern.test(value)).map(([label]) => label);
  const isValue = context.messageType === "VALUE_DM" || context.actionType === "value_dm";
  if (isValue && QUESTION_END.test(value)) violations.push("question/CTA ending");
  if (isValue && LINK.test(value)) violations.push("unsolicited link");
  const exception = context.explicitProspectRequest === true && String(context.prospectRequestEvidence || "").trim().length >= 12;
  if (exception && !isValue) {
    // A real, recorded request can justify fulfilling a commitment. It never authorizes a sales pitch or unrelated CTA.
    const allowedCommitmentOnly = violations.every(v => v === "audit offer" || v === "breakdown offer" || v === "permission ask");
    if (allowedCommitmentOnly) return { allowed: true, violations: [], reason: "Explicit prospect-requested commitment with recorded evidence." };
  }
  return violations.length
    ? { allowed: false, violations, reason: "Outbound policy blocked: " + violations.join(", ") + "." }
    : { allowed: true, violations: [], reason: "Passed outbound policy." };
}
