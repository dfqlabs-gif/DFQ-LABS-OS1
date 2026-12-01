export interface PublicResearchResult {
  title?: string;
  url?: string;
  snippet?: string;
}

const STOP_WORDS = new Set([
  "about","after","again","also","among","because","being","between","could","their","there","these","those",
  "which","while","where","would","your","from","with","that","this","they","them","have","were","what",
  "when","will","into","more","some","than","then","very","just","only","real","estate","property","properties",
  "company","limited","ltd","nigeria","nigerian","https","www","com","org","net","instagram","facebook","linkedin"
]);

function tokens(value: string): string[] {
  return String(value || "").toLowerCase().match(/[a-z0-9]{4,}/g)?.filter(token => !STOP_WORDS.has(token)) || [];
}

function normalizedHost(hostname: string): string {
  return hostname.toLowerCase().replace(/^www\./, "");
}

function sameProspectHost(sourceHost: string, targetHost: string): boolean {
  const source = normalizedHost(sourceHost);
  const target = normalizedHost(targetHost);
  return source === target || source.endsWith("." + target) || target.endsWith("." + source);
}

/** Only accept research that actually resolves to the prospect's recorded public page/domain. */
export function qualifyProspectPageResearch(pageUrl: string, results: PublicResearchResult[]): {
  qualified: boolean;
  usable: PublicResearchResult[];
  reason?: string;
} {
  let targetHost = "";
  try { targetHost = new URL(pageUrl).hostname; } catch {
    return { qualified: false, usable: [], reason: "The recorded prospect page URL is invalid." };
  }
  if (!/^https?:$/i.test(new URL(pageUrl).protocol)) {
    return { qualified: false, usable: [], reason: "The recorded prospect page URL is not public HTTP(S)." };
  }
  const usable = (results || []).filter(item => {
    try {
      const url = new URL(String(item.url || ""));
      const sameDomain = sameProspectHost(url.hostname, targetHost);
      return sameDomain && tokens(String(item.title || "") + " " + String(item.snippet || "")).length >= 8;
    } catch { return false; }
  }).slice(0, 5);
  if (!usable.length) return { qualified: false, usable, reason: "Search did not return substantive evidence from the prospect's own public domain/page." };
  return { qualified: true, usable };
}

/** A generated value DM must be concise, non-promotional, actionable and tied to the researched evidence. */
export function validateValueDmDraft(
  draft: string,
  researchText: string,
  companyName = "",
): { valid: boolean; reason?: string } {
  const value = String(draft || "").trim();
  const words = value.split(/\s+/).filter(Boolean);
  const sentences = value.split(/[.!?]+/).map(s => s.trim()).filter(Boolean);
  if (words.length < 25 || words.length > 100 || sentences.length < 2 || sentences.length > 4) {
    return { valid: false, reason: "Draft must be 25–100 words across 2–4 concise sentences." };
  }
  if (/\b(audit|breakdown|consultation|book a call|schedule a call|meeting|proposal|our services|our agency|let me know|would you like|can i send|shall i send|reply|reach out|contact me|work with you|hire us|dm me)\b/i.test(value)) {
    return { valid: false, reason: "Draft contains a sales pitch, CTA, permission ask or audit offer." };
  }
  if (/\b(post consistently|know your audience|build trust|use better hooks|create engaging content|improve your social media)\b/i.test(value)) {
    return { valid: false, reason: "Draft relies on generic advice rather than a concrete recommendation." };
  }
  const researchTokens = new Set(tokens(researchText));
  const draftTokens = tokens(value);
  const sharedEvidence = draftTokens.filter(token => researchTokens.has(token));
  const companyTokens = tokens(companyName);
  const mentionsCompany = companyTokens.length > 0 && companyTokens.some(token => draftTokens.includes(token));
  if (sharedEvidence.length < 2 && !mentionsCompany) {
    return { valid: false, reason: "Draft does not visibly connect to the prospect-specific research." };
  }
  return { valid: true };
}
