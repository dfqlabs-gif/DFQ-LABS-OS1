export type ManagerIntent =
  | { kind: "value_nurture"; count: number }
  | { kind: "follow_up"; count: number; useLastSuggestedCohort?: boolean }
  | { kind: "review_queue" }
  | { kind: "review_new_leads"; count: number }
  | { kind: "outreach_list" }
  | { kind: "scout_approved_drafts"; count: number }
  | { kind: "ambiguous_approval" }
  | { kind: "scout"; city?: string }
  | { kind: "linkedin"; topic?: string }
  | { kind: "reset"; agent: "scout" | "writer" | "outreach_writer" | "linkedin_writer" | "closer" | "dispatcher" | "inbox_sync" }
  | { kind: "status" }
  | { kind: "period_report"; period: "weekly" | "monthly" }
  | { kind: "other" };

function requestedCount(message: string, fallback = 10): number {
  const match = message.match(/\b(\d{1,2})\s*(?:new\s+)?(?:dms?|direct messages?|messages|follow.?ups?|leads?|prospects?|contacts?)\b/i);
  return Math.min(40, Math.max(1, Number(match?.[1] || fallback)));
}

/** Resolve specific operating requests before broad words such as "find". */
export function parseManagerIntent(input: string): ManagerIntent {
  const message = String(input || "").trim();
  if (/^(?:approved|approve|yes|go ahead|proceed|looks good|ship it)[.!\\s]*$/i.test(message)) return { kind: "ambiguous_approval" };
  const reset = message.match(/^\/reset(?:@\w+)?\s+(scout|writer|outreach_writer|linkedin_writer|closer|dispatcher|inbox_sync)$/i);
  if (reset) return { kind: "reset", agent: reset[1].toLowerCase() as any };
  const referencesApprovedLeads =
    /\b(?:approved|accepted|cleared)\b.{0,100}\b(?:new )?leads?\b/i.test(message) ||
    /\b(?:new )?leads?\b.{0,100}\b(?:approved|accepted|cleared)\b/i.test(message);
  if (referencesApprovedLeads &&
      /\b(?:drafts?|dms?|messages)\b/i.test(message) &&
      /\b(?:scout|new leads|said leads|those leads|approved leads)\b/i.test(message)) {
    return { kind: "scout_approved_drafts", count: requestedCount(message) };
  }

  if (/^\/scout(?:@\w+)?(?:\s+(.+))?$/i.test(message) ||
      /\b(?:scout for new leads|find new leads|discover new prospects|source new prospects|prospect for new companies)\b/i.test(message)) {
    const city = message.match(/\b(Abuja|Lagos|Port Harcourt|Delta State|Edo State)\b/i)?.[0];
    return { kind: "scout", city };
  }
  const linkedin = message.match(/^\/linkedin(?:@\w+)?(?:\s+(.+))?$/i);
  if (linkedin || /\b(linked\s*in post|linked\s*in article)\b/i.test(message)) return { kind: "linkedin", topic: linkedin?.[1] };

  if (/\b(?:who(?:'s| is) on (?:the )?list|who should we (?:reach out to|follow up with)|who are we (?:following up with|reaching out to|contacting)|list (?:the )?(?:priority )?follow.?ups)\b/i.test(message)) return { kind: "outreach_list" };

  if (/\b(?:review|show|list|see|inspect)\b.{0,60}\b(?:\d{1,2}\s+)?(?:new\s+)?(?:scout\s+)?leads?\b/i.test(message) ||
      /\b(?:new\s+)?scout\s+leads?\b.{0,60}\b(?:review|show|list|see|inspect)\b/i.test(message)) {
    return { kind: "review_new_leads", count: requestedCount(message) };
  }

  if (/^\/(?:review|approvals?)(?:@\w+)?$/i.test(message) ||
      /\b(?:show|send|resend|list|open|review)\b.{0,55}\b(?:pending approvals?|approval queue|pending drafts?|draft queue)\b/i.test(message)) {
    return { kind: "review_queue" };
  }

  if ((/\b(value|useful insight|provide value|giving value|relationship building|build(?:ing)? (?:the )?relationship|specific gaps? on (?:their|the) page|one useful piece of advice|actionable advice|value dm)\b/i.test(message) &&
       /\b(dm|dms|direct messages?|messages|leads|prospects|contacts|pipeline)\b/i.test(message)) ||
      /\b(find|identify|spot)\b.{0,45}\b(specific )?gaps?\b.{0,60}\b(page|profile|content)\b/i.test(message)) {
    return { kind: "value_nurture", count: requestedCount(message) };
  }

  if (/^\/nurture(?:@\w+)?$/i.test(message) ||
      /\b(nurture|follow.?up)\b/i.test(message) ||
      /\b(?:draft|write|prepare|generate|create|craft)\b.{0,45}\b(?:dms?|direct messages?|messages|follow.?ups?)\b/i.test(message)) {
    const useLastSuggestedCohort = /\b(?:these|those|the above|you suggested|you listed|ones you suggested)\b/i.test(message);
    return { kind: "follow_up", count: requestedCount(message), ...(useLastSuggestedCohort ? { useLastSuggestedCohort: true } : {}) };
  }

  const periodReport = message.match(/^\/?(weekly|monthly)(?:\s+(?:operating\s+)?(?:report|summary))?$/i) || message.match(/\b(weekly|monthly)\s+(?:operating\s+)?report\b/i);
  if (periodReport) return { kind: "period_report", period: periodReport[1].toLowerCase() as "weekly" | "monthly" };

  if (/^(?:\/status|\/report|status|pipeline|pipeline overview|operational status|daily report|what(?:'s| is) the (?:status|pipeline)|give me (?:the )?(?:status|daily report))\b/i.test(message)) return { kind: "status" };
  return { kind: "other" };
}
