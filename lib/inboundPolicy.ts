/**
 * Conservative classifier for the small set of factual inbound questions
 * eligible for automatic replies. Anything commercial, sensitive or ambiguous
 * must stay in the founder approval queue.
 */
export function isRoutineInboundFaq(text: string): boolean {
  const value = String(text || "").trim();
  if (value.length < 8 || value.length > 700) return false;
  if (/\b(price|pricing|cost|quote|quotation|discount|budget|proposal|contract|agreement|invoice|payment|refund|complaint|complain|angry|lawsuit|legal|negotiate|negotiation|book a call|schedule a meeting|appointment|urgent|stop|unsubscribe|remove me|not interested|cancel)\b/i.test(value)) return false;
  return /\b(what do you do|what does dfq ?labs do|what services|your services|what is included|what's included|what does the audit cover|what is the audit|how does the audit work|how does it work|how long does (?:the )?(?:audit|process|project) take|where are you based|who are you|tell me about (?:your|dfq)|what can you help with)\b/i.test(value);
}

/** Ordinary conversational messages can be answered; commercial, sensitive,
 * opt-out, or ambiguous commitment requests must remain in founder review. */
export function isSafeInboundAutoReply(text: string): boolean {
  const value = String(text || "").trim();
  if (value.length < 2 || value.length > 700) return false;
  if (/\b(price|pricing|cost|quote|quotation|discount|budget|proposal|contract|agreement|invoice|payment|refund|complaint|complain|angry|lawsuit|legal|negotiate|negotiation|guarantee|guaranteed|urgent|stop|unsubscribe|remove me|not interested|cancel|human agent|speak to (?:a )?person|call me now|how did you get my number|where did you get my number|legal structure|book a call|schedule a call|schedule a meeting|book a meeting|appointment|set up a meeting|arrange a meeting)\b/i.test(value)) return false;
  if (isRoutineInboundFaq(value)) return true;
  return /^(?:hi|hello|hey|good morning|good afternoon|good evening|thanks|thank you|okay|ok|noted|great|sounds good|we are interested|i am interested|i'm interested|interested|tell me more|please share|send me (?:more )?details|share (?:the )?details|go ahead|yes|sure|alright|understood)\b/i.test(value);
}


/** Unknown senders receive only a neutral acknowledgement for a small set of
 * unambiguous greetings. No factual, commercial, or commitment response is
 * generated until the sender is identified and a founder reviews the thread. */
export function isSafeUnknownContactAcknowledgement(text: string): boolean {
  const value = String(text || "").trim();
  if (value.length < 2 || value.length > 80) return false;
  return /^(?:hi|hello|hey|good morning|good afternoon|good evening|thanks|thank you|i am interested|i'm interested|interested)[!.?]*$/i.test(value);
}
