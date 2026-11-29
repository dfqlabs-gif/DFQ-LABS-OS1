import { searchWebWithFallback, type WebSearchResult } from "./webSearch.js";

export interface ProspectResearchProfile {
  companyName: string;
  status: "verified" | "partial" | "insufficient";
  confidence: "high" | "medium" | "low";
  summary: string;
  website: string | null;
  instagram: string | null;
  linkedin: string | null;
  facebook: string | null;
  sources: Array<{ title: string; url: string; excerpt: string; provider: string }>;
  queries: string[];
  researchedAt: string;
  limitations: string[];
}

const SOCIAL_HOSTS: Record<string, "instagram" | "linkedin" | "facebook"> = {
  "instagram.com": "instagram", "www.instagram.com": "instagram",
  "linkedin.com": "linkedin", "www.linkedin.com": "linkedin",
  "facebook.com": "facebook", "www.facebook.com": "facebook", "m.facebook.com": "facebook",
};
const GENERIC = new Set(["team","the","company","limited","ltd","llc","plc","developers","developer","development","properties","property","realty","real","estate","homes","group","nigeria","nigerian","abuja","lagos","port","harcourt"]);

function tokens(value: string): string[] {
  return String(value || "").toLowerCase().match(/[a-z0-9]{3,}/g)?.filter(token => !GENERIC.has(token)) || [];
}
function hostOf(value: string): string {
  try { return new URL(value).hostname.toLowerCase().replace(/^www\./, ""); } catch { return ""; }
}
function isHttp(value: string): boolean {
  try { const u = new URL(value); return u.protocol === "https:" || u.protocol === "http:"; } catch { return false; }
}
function scoreResult(company: string, item: WebSearchResult): number {
  const wanted = tokens(company);
  const haystack = (item.title + " " + item.snippet + " " + item.url).toLowerCase();
  if (!wanted.length) return 0;
  const matches = wanted.filter(token => haystack.includes(token)).length;
  const phrase = wanted.length > 0 && wanted.every(token => haystack.includes(token)) ? 3 : 0;
  const realEstate = /real estate|property|properties|developer|development|realtor|broker|architecture|construction|homes|residential|commercial|land|estate/.test(haystack) ? 1 : 0;
  return matches * 2 + phrase + realEstate;
}

export async function researchProspectCompany(input: {
  companyName: string;
  contactName?: string;
  city?: string;
  industry?: string;
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
}): Promise<ProspectResearchProfile> {
  const companyName = String(input.companyName || "").trim().slice(0, 180);
  if (!companyName || /^(unknown company|unknown|n\/a|not available|unassigned|none)$/i.test(companyName)) {
    throw new Error("A real company or brand name is required before public research can begin.");
  }
  const location = String(input.city || "Nigeria").trim().slice(0, 80);
  const queries = [
    "\"" + companyName.replace(/"/g, "") + "\" " + location + " real estate company official",
    "\"" + companyName.replace(/"/g, "") + "\" Instagram",
    "\"" + companyName.replace(/"/g, "") + "\" LinkedIn property Nigeria",
    "\"" + companyName.replace(/"/g, "") + "\" website projects developments",
  ];
  const search = await searchWebWithFallback(queries, input.env, input.fetchImpl);
  const ranked = search.results
    .filter(item => isHttp(item.url))
    .map(item => ({ item, score: scoreResult(companyName, item) }))
    .filter(row => row.score >= 3)
    .sort((a, b) => b.score - a.score);
  const selected: WebSearchResult[] = [];
  const seen = new Set<string>();
  for (const row of ranked) {
    const key = row.item.url.toLowerCase().replace(/\/$/, "");
    if (!seen.has(key)) { seen.add(key); selected.push(row.item); }
    if (selected.length >= 12) break;
  }

  const links: Record<string, string> = { website: "", instagram: "", linkedin: "", facebook: "" };
  const companyTokens = tokens(companyName);
  const distinctDomains = new Set<string>();
  for (const item of selected) {
    const host = hostOf(item.url);
    const social = SOCIAL_HOSTS[host];
    if (social && !links[social]) links[social] = item.url;
    else if (!social && host && !/google\.|bing\.|yahoo\.|youtube\.com|wikipedia\.org|medium\.com|nigeriapropertycentre|propertypro\.ng/i.test(host)) {
      const score = scoreResult(companyName, item);
      if (score >= Math.max(4, companyTokens.length * 2) && !links.website) links.website = item.url;
      distinctDomains.add(host);
    }
  }
  const sources = selected.slice(0, 8).map(item => ({
    title: item.title.slice(0, 200), url: item.url.slice(0, 500),
    excerpt: item.snippet.slice(0, 1000), provider: item.provider,
  }));
  const verifiedSignalCount = Number(!!links.website) + Number(!!links.instagram) + Number(!!links.linkedin) + Number(!!links.facebook);
  const strongEvidence = ranked.filter(row => row.score >= Math.max(5, companyTokens.length * 2));
  const strongEvidenceCount = strongEvidence.length;
  const independentDomainCount = new Set(strongEvidence.map(row => hostOf(row.item.url)).filter(Boolean)).size;
  const highConfidence = verifiedSignalCount >= 2 && strongEvidenceCount >= 2 && independentDomainCount >= 2;
  const mediumConfidence = strongEvidenceCount >= 2;
  const confidence = highConfidence ? "high" : mediumConfidence ? "medium" : "low";
  const status = highConfidence ? "verified" : mediumConfidence ? "partial" : "insufficient";
  const summary = sources.slice(0, 5).map(source => source.title + ": " + source.excerpt).join("\n").slice(0, 5000);
  return {
    companyName, status, confidence, summary,
    website: links.website || null, instagram: links.instagram || null,
    linkedin: links.linkedin || null, facebook: links.facebook || null,
    sources, queries: search.queries, researchedAt: new Date().toISOString(),
    limitations: [
      "Search snippets and public indexed pages only; not every social profile is publicly indexable.",
      "A name match is not proof of ownership. Treat ambiguous candidate URLs as unverified until manually confirmed.",
      ...(selected.length ? [] : ["No sufficiently attributable public result was found for this company name."]),
    ],
  };
}
