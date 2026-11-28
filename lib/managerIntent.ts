export type ManagerIntent =
  | { kind: "value_nurture"; count: number }
  | { kind: "follow_up"; count: number }
  | { kind: "scout"; city?: string }
  | { kind: "linkedin"; topic?: string }
  | { kind: "reset"; agent: "scout" | "writer" | "closer" | "dispatcher" | "inbox_sync" }
  | { kind: "status" }
  | { kind: "other" };

function requestedCount(message: string, fallback = 10): number {
  const match = message.match(/\b(\d{1,2})\s*(?:dms?|direct messages?|messages|leads|prospects|contacts)\b/i);
  return Math.min(40, Math.max(1, Number(match?.[1] || fallback)));
}

/** Resolve specific operating requests before broad words such as "find". */
export function parseManagerIntent(input: string): ManagerIntent {
  const message = String(input || "").trim();
  const reset = message.match(/^\/reset(?:@\w+)?\s+(scout|writer|closer|dispatcher|inbox_sync)$/i);
  if (reset) return { kind: "reset", agent: reset[1].toLowerCase() as any };
  if (/^\/scout(?:@\w+)?(?:\s+(.+))?$/i.test(message) ||
      /\b(?:scout for new leads|find new leads|discover new prospects|source new prospects|prospect for new companies)\b/i.test(message)) {
    const city = message.match(/\b(Abuja|Lagos|Port Harcourt|Delta State|Edo State)\b/i)?.[0];
    return { kind: "scout", city };
  }
  const linkedin = message.match(/^\/linkedin(?:@\w+)?(?:\s+(.+))?$/i);
  if (linkedin || /\b(linkedin post|linkedin article)\b/i.test(message)) return { kind: "linkedin", topic: linkedin?.[1] };
  if ((/\b(value|useful insight|provide value|giving value|relationship building|build(?:ing)? (?:the )?relationship|specific gaps? on (?:their|the) page|one useful piece of advice|actionable advice|value dm)\b/i.test(message) &&
       /\b(dm|dms|direct messages?|messages|leads|prospects|contacts|pipeline)\b/i.test(message)) ||
      /\b(find|identify|spot)\b.{0,45}\b(specific )?gaps?\b.{0,60}\b(page|profile|content)\b/i.test(message)) {
    return { kind: "value_nurture", count: requestedCount(message) };
  }
  if (/^\/nurture(?:@\w+)?$/i.test(message) || /\b(nurture|follow.?up)\b/i.test(message)) return { kind: "follow_up", count: requestedCount(message) };
  if (/^(?:\/status|\/report|status|pipeline|pipeline overview|operational status|daily report|what(?:'s| is) the (?:status|pipeline)|give me (?:the )?(?:status|daily report))\b/i.test(message)) return { kind: "status" };
  return { kind: "other" };
}
