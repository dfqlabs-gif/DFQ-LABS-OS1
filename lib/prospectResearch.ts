import { searchWebWithFallback, type WebSearchResult } from "./webSearch.js";

export interface ProspectResearchProfile {
  companyName: string;
  status: "verified" | "probable" | "insufficient" | "conflicting";
  confidence: "high" | "medium" | "low";
  summary: string;
  pageEvidence: string;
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

function normalizeSocialProfileUrl(value: string, social: "instagram" | "linkedin" | "facebook"): string | null {
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase().replace(/^www\\./, "");
    const path = url.pathname.replace(/\\/+$/, "");
    if (social === "instagram" && host === "instagram.com" && /^\\/[A-Za-z0-9._]+$/.test(path)) return "https://www.instagram.com" + path + "/";
    if (social === "linkedin" && host === "linkedin.com" && /^\\/company\\/[A-Za-z0-9._%-]+$/i.test(path)) return "https://www.linkedin.com" + path + "/";
    if (social === "facebook" && host === "facebook.com" && /^\\/[A-Za-z0-9.%-]+$/.test(path)) return "https://www.facebook.com" + path + "/";
    return null;
  } catch { return null; }
}

function isSafePublicHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.includes(":")) return false;
  const ip = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!ip) return true;
  const a = Number(ip[1]), b = Number(ip[2]);
  return !(a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || a >= 224);
}

async function fetchWebsiteEvidence(url: string, fetchImpl: typeof fetch): Promise<string> {
  if (!isHttp(url)) return "";
  const original = new URL(url);
  if (!isSafePublicHost(original.hostname)) return "";
  try {
    const response = await fetchImpl(url, {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; DFQLabsProspectResearch/1.0)", Accept: "text/html,text/plain" },
      redirect: "follow",
      signal: AbortSignal.timeout(12000),
    });
    const finalUrl = new URL(response.url || url);
    if (!response.ok || hostOf(finalUrl.toString()) !== hostOf(url) || !isSafePublicHost(finalUrl.hostname)) return "";
    const contentType = response.headers.get("content-type") || "";
    if (!contentType.includes("text/html") && !contentType.includes("text/plain")) return "";
    const raw = (await response.text()).slice(0, 1_000_000);
    const title = (raw.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || finalUrl.pathname || finalUrl.host).replace(/<[^>]+>/g, " ").trim();
    const body = raw.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<noscript[\s\S]*?<\/noscript>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">").replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'").replace(/\s+/g, " ").trim();
    return ("Page title: " + title + "\nPage URL: " + finalUrl.toString() + "\nVisible page text: " + body).slice(0, 8000);
  } catch {
    return "";
  }
}
function scoreResult(company:string,item:WebSearchResult,location="Nigeria"):number{
 const wanted=tokens(company),haystack=(item.title+" "+item.snippet+" "+item.url).toLowerCase();if(!wanted.length)return 0;
 const matches=wanted.filter(token=>haystack.includes(token)).length;if(matches===0||(wanted.length>1&&matches<Math.ceil(wanted.length/2)))return 0;
 const exactBrand=haystack.includes(company.toLowerCase())?4:0;
 const realEstate=/real estate|property|properties|developer|development|realtor|broker|architecture|construction|homes|residential|commercial|land|estate/.test(haystack)?2:0;
 const locationMatch=tokens(location).some(token=>haystack.includes(token))?2:0;return matches*2+exactBrand+realEstate+locationMatch;
}

export async function researchProspectCompany(input: {
  companyName: string;
  contactName?: string;
  city?: string;
  industry?: string;
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
  search?: (queries: string[]) => Promise<{ results: WebSearchResult[]; provider: string; queries: string[] }>;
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
  const search = input.search ? await input.search(queries) : await searchWebWithFallback(queries, input.env, input.fetchImpl);
  const ranked = search.results
    .filter(item => isHttp(item.url))
    .map(item => ({ item, score: scoreResult(companyName, item, location) }))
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
  for (const item of selected) {
    const host = hostOf(item.url);
    const social = SOCIAL_HOSTS[host];
    const score=scoreResult(companyName,item,location);
    if(score<Math.max(6,companyTokens.length*2))continue;
    const normalizedSocial = social ? normalizeSocialProfileUrl(item.url, social) : null;
    if (social && !normalizedSocial) continue;
    if (social && !links[social]) links[social] = normalizedSocial!;
    else if(!social&&host&&!/google\.|bing\.|yahoo\.|youtube\.com|wikipedia\.org|medium\.com|rocketreach\.co|nigeriapropertycentre|propertypro\.ng/i.test(host)&&!links.website)links.website=item.url;
  }
  const sources = selected.slice(0, 8).map(item => ({
    title: item.title.slice(0, 200), url: item.url.slice(0, 500),
    excerpt: item.snippet.slice(0, 1000), provider: item.provider,
  }));
  const verifiedSignalCount = Number(!!links.website) + Number(!!links.instagram) + Number(!!links.linkedin) + Number(!!links.facebook);
  const strongEvidence = ranked.filter(row => row.score >= Math.max(5, companyTokens.length * 2));
  const strongEvidenceCount = strongEvidence.length;
  const independentDomainCount = new Set(strongEvidence.map(row => hostOf(row.item.url)).filter(Boolean)).size;
  const pageEvidence = links.website ? await fetchWebsiteEvidence(links.website, input.fetchImpl || fetch) : "";
  const pageTokens=new Set(tokens(pageEvidence)),companyOnOfficialPage=!!links.website&&companyTokens.some(token=>pageTokens.has(token)),locationOnOfficialPage=!!links.website&&pageEvidence.toLowerCase().includes(location.toLowerCase());
  const socialIdentitySupported=[links.instagram,links.linkedin,links.facebook].some(Boolean)&&selected.some(item=>!!SOCIAL_HOSTS[hostOf(item.url)]&&scoreResult(companyName,item,location)>=Math.max(8,companyTokens.length*2));
  const targetCity=location.split(",")[0].trim().toLowerCase();
  const conflictingLocationEvidence=ranked.some(row=>{
    if(row.score<Math.max(5,companyTokens.length*2))return false;
    const text=row.item.title+" "+row.item.snippet;
    const claim=/\b(?:based|located|headquartered)\s+in\s+([A-Z][A-Za-z-]+)/.exec(text);
    if(!claim)return false;
    const claimedCity=claim[1].toLowerCase();
    return claimedCity!==targetCity&&!["nigeria","ghana","kenya","canada","usa","uk","uae"].includes(claimedCity)&&!text.toLowerCase().includes(targetCity);
  });
  const highConfidence=companyOnOfficialPage&&locationOnOfficialPage&&socialIdentitySupported&&independentDomainCount>=2&&verifiedSignalCount>=2;
  const mediumConfidence=(companyOnOfficialPage&&strongEvidenceCount>=1)||(socialIdentitySupported&&strongEvidenceCount>=2);
  const confidence=conflictingLocationEvidence?"low":highConfidence?"high":mediumConfidence?"medium":"low";
  const status=conflictingLocationEvidence?"conflicting":highConfidence?"verified":mediumConfidence?"probable":"insufficient";
  if (status === "conflicting") {
    links.website = "";
    links.instagram = "";
    links.linkedin = "";
    links.facebook = "";
  }
  const summary = [sources.slice(0, 5).map(source => source.title + ": " + source.excerpt).join("\n"), pageEvidence].filter(Boolean).join("\n\n").slice(0, 10000);
  return {
    companyName, status, confidence, summary, pageEvidence,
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
