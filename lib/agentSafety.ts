/**
 * Conservative WhatsApp/DM opt-out classifier.
 * "Not interested in the property" and incidental wording such as "stop by"
 * are intentionally not treated as communication opt-outs.
 */
function messageFragments(value: string): string[] {
  const raw = String(value || "").replace(/\r/g, "\n");
  // CRM imports often store a whole exported conversation in one field:
  // [20/05/2026, 12:33:31] Contact: message text
  const lines = raw.split(/\n+/).map(line => line.trim()).filter(Boolean);
  return lines.map(line => {
    const bracket = line.match(/^\[[^\]]{4,80}\]\s*[^:]{1,100}:\s*(.*)$/);
    if (bracket) return bracket[1].trim();
    const whatsapp = line.match(/^\d{1,2}\/\d{1,2}(?:\/\d{2,4})?,?\s+\d{1,2}:\d{2}(?:\s?[AP]M)?\s+-\s+[^:]{1,100}:\s*(.*)$/i);
    if (whatsapp) return whatsapp[1].trim();
    return line;
  }).filter(Boolean);
}

function isOptOutFragment(value: string): boolean {
  const text = String(value ?? "").trim().toLowerCase().replace(/[.!?]+$/g, "").replace(/\s+/g, " ");
  if (!text) return false;
  if (/^(stop|unsubscribe|remove me|remove my number|take me off (?:your )?(?:list|contact list)|do not contact me|don't contact me|dont contact me|no more messages|no more texts|no more whatsapp messages|stop messaging me|please stop contacting me|not interested|i am not interested|i'm not interested|leave me alone)( thanks| please)?$/.test(text)) return true;
  const clearRejection = /\b(?:i am not interested|i'm not interested|not interested)\b(?!\s+in\s+(?:the\s+)?(?:property|development|unit|house|apartment|land))/.test(text);
  return clearRejection || /\b(stop sending (?:me )?(?:messages|texts|whatsapp)|do not (?:message|contact) me|don't (?:message|contact) me|dont (?:message|contact) me|remove me from (?:your )?(?:list|contact list)|remove my number|take me off (?:your )?(?:list|contact list)|unsubscribe me|not interested in (?:being contacted|further contact|further messages)|don't do that again|do not do that again|dont do that again|stop contacting me|please don't message me|please do not message me)\b/.test(text);
}

/** True when any standalone message or imported transcript contains a clear opt-out. */
export function isExplicitOptOut(value: unknown): boolean {
  const raw = String(value ?? "").trim();
  if (!raw) return false;
  return messageFragments(raw).some(isOptOutFragment);
}

export function containsExplicitOptOut(messages: unknown[]): boolean {
  return messages.some(isExplicitOptOut);
}
