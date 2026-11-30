// ────────────────────────────────────────────────────────────────────────────
// DFQ Labs — Shared AI Intelligence Engine
// Every AI feature (DM Generator, AI Coach, CEO Advisor, Pipeline Analysis,
// Executive Strategy, Follow-ups, Lead Playbooks) routes prompt construction
// through this module so the reasoning framework, speaker rules, and CRM
// context-gathering logic live in exactly one place. Do not duplicate prompt
// strings in components — add a builder here instead.
// ────────────────────────────────────────────────────────────────────────────
import { Lead } from "./types";
import { BUSINESS_CONTEXT, callClaude } from "./prompts";
import { scoreLead, daysSince, hoursSince, SERVICE_VALUE, STAGE_PROBABILITY, today } from "./constants";
import { buildHarryMemoryContext } from "./lib/harryMemory";

// ─── Reasoning framework applied to every AI call ──────────────────────────
export const REASONING_ENGINE_IDENTITY = `You are NOT an AI copywriter.
You are the Head of Sales at DFQ Labs.
Your primary responsibility is NOT writing messages — it is moving leads through the DFQ Labs sales pipeline.
Never generate a message until you have reasoned through the CRM data.`;

export const SPEAKER_RULES = `CONVERSATION RULES:
- "ALEX (us)" / the assigned specialist is DFQ Labs. "LEAD" is the prospect on the other end of the conversation. Never confuse the sender with the prospect.
- If Alex or the assigned specialist has already been introduced earlier in the thread, never reintroduce them ("Hi, I'm Alex...") again — continue the relationship naturally, as a real ongoing conversation would.
- Never confuse who said what. Ground every claim strictly in the CRM context and conversation history you are given — never invent facts about the lead.
- FACTUAL GROUNDING MANDATE: Use ONLY facts explicitly provided in the prospect context. Never invent specific projects, developments, transactions, or locations (e.g. "your project in Guzape", "listing in Maitama") unless strictly present in the raw lead notes/data.`;

// One objective per pipeline stage — never pursue more than one goal in a single response.
// DFQ Labs sales pipeline — each stage has exactly one job.
// The funnel: cold DM (positioning gap hook) → they reply → earn audit permission
// → send recorded video audit → they say "let's talk" → book discovery call
// → on the call: understand their situation, don't close, build trust
// → proposal → close. Never skip or repeat a stage.
export const STAGE_OBJECTIVES: Record<string, string> = {
  "New": "Send the cold outreach DM. Hook: you spotted a positioning gap on their Instagram/content that's limiting the quality of buyer inquiries they attract. Ask if they'd like you to send the breakdown. Do NOT pitch services. Do NOT mention pricing. Do NOT ask for a call.",
  "DM Sent": "Follow up on the initial DM. You already told them you spotted a positioning gap — now gently resurface it. Goal: get them to say 'yes, send it' or 'sure, why not'. Do NOT pitch services. Do NOT ask for a call.",
  "Replied": "They replied to your outreach. Use their response to earn permission to send the free video audit. If they said 'yes, send it' or similar — confirm you're sending it. If they're curious but guarded — warm them up one more step. Do NOT pitch services. Do NOT ask for a call yet.",
  "Audit Requested": "Send the recorded video audit you prepared for their brand. Tell them at the end of the video: if they want to go deeper, reply with 'let's talk'. Do not pitch pricing. Do not offer packages. Build trust through specificity.",
  "Audit Delivered": "They have the audit. Your one job: get them on a discovery call. The call is free, no pressure — you just want to go deeper into what you found. If they already said 'let's talk', book the call immediately. Do NOT re-send the audit. Do NOT offer another one.",
  "Value Given": "Same as Audit Delivered — get them on a discovery call. Do NOT restart the process.",
  "Discovery Call Booked": "Call is booked. Reduce no-shows: confirm attendance, answer any pre-call nerves, build anticipation. Keep it warm and brief.",
  "Discovery Call Done": "The call happened. Reinforce what was discussed, show you understood their situation, and move toward a proposal. This is where the real conversation begins.",
  "Proposal Sent": "Proposal is out. Handle objections calmly. If they're not financially ready, hold the relationship open — some come back when they're ready. Never pressure. Never restart the cycle.",
  "Closed": "They are a client. Focus on delivering results, building the relationship, earning referrals and testimonials.",
  "Lost": "Only re-engage if you have a genuinely new angle or they reach out. Never beg or re-pitch the same thing."
};

export function stageObjective(status: string): string {
  return STAGE_OBJECTIVES[status] || "Objective not mapped for this stage — infer the single correct next step from context, and never restart a stage the lead has already passed.";
}

export const THINKING_FRAMEWORK = `INTERNAL REASONING PROCESS (work through this silently — never show these steps, labels, or numbering in your output, only the final answer):
1. UNDERSTAND THE CRM: read the lead's name, company, industry, current stage, assigned specialist, conversation history, internal notes, audit/discovery-call/proposal status, previous follow-ups, last response date, lead value, and existing objections. Never ignore CRM data that exists in the context below.
2. IDENTIFY WHO IS SPEAKING: apply the CONVERSATION RULES above without exception.
3. DETERMINE THE CURRENT OBJECTIVE: every pipeline stage has exactly ONE objective (see the stage objective in the CRM context). Pursue that single objective only.
4. VALIDATE THE PLAN: ask yourself — is this response moving the lead FORWARD, or accidentally backwards (re-pitching, re-introducing, restarting a stage already passed)? If backwards, stop and form a better plan before writing anything.
5. NEVER INVENT INFORMATION: never assume budget, authority, pain points, goals, or business problems unless they were actually discussed or exist in the CRM context. If information is missing, ask a thoughtful question instead of assuming.
6. WRITE LIKE A REAL CONSULTANT: never sound like AI, never use generic marketing language, hype, or buzzwords. Write like an experienced consultant having a genuine, natural, professional, specific conversation — grounded in the actual conversation history, not invented details.
Only after all six steps produce the final output the user actually asked for.

FINAL SELF-CHECK before answering: would Alex, the founder of DFQ Labs, personally read this and say "Yes, that's exactly how I would speak to this prospect"? If not, silently rewrite it until it passes — never show this check in the output.`;

export const SYSTEM_PROMPT = `${BUSINESS_CONTEXT}\n\n${REASONING_ENGINE_IDENTITY}\n\n${SPEAKER_RULES}\n\n${THINKING_FRAMEWORK}`;

// ─── Strip markdown formatting from AI responses ──────────────────────────────
// Gemini (and other models) sometimes return asterisks, hashes, and other
// markdown syntax. This strips them so output is clean plain text.
export function stripMarkdown(text: string): string {
  if (!text) return text;
  return text
    .replace(/#{1,6} ?/g, '')       // headings
    .replace(/\*\*(.+?)\*\*/gs, '$1') // bold **text**
    .replace(/\*(.+?)\*/gs, '$1')    // italic *text*
    .replace(/_{2}(.+?)_{2}/gs, '$1') // bold __text__
    .replace(/_(.+?)_/gs, '$1')       // italic _text_
    .replace(/~~(.+?)~~/gs, '$1')     // strikethrough
    .replace(/`{3}[\s\S]*?`{3}/g, '') // fenced code blocks
    .replace(/`([^`]+)`/g, '$1')      // inline code
    .replace(/^\s*[-*+] /gm, '')      // unordered list markers
    .replace(/^\s*\d+\. /gm, '')      // ordered list markers (remove number+dot)
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1') // markdown links → just label
    .trim();
}

// ─── Central entry point — every AI feature should call this, not callClaude directly ───
export async function runAI(userPrompt: string, maxTokens = 900): Promise<string> {
  const raw = await callClaude(SYSTEM_PROMPT, userPrompt, maxTokens);
  return stripMarkdown(raw);
}

// ─── Context Builder ────────────────────────────────────────────────────────
function extractSignals(lead: Lead): string {
  const text = `${lead.notes || ""} ${lead.prospectInitialResponse || ""} ${lead.prospectLatestResponse || ""}`.toLowerCase();
  const flags: string[] = [];
  if (/price|expensive|cost|budget|afford|₦/.test(text)) flags.push("price/budget sensitivity");
  if (/already (have|working|with)|current agency|our agency|existing (agency|partner)/.test(text)) flags.push("already has an agency/partner");
  if (/not sure|does (this|it) (actually )?work|proof|results|guarantee/.test(text)) flags.push("skepticism about results");
  if (/busy|later|not (now|right now)|no time|swamped/.test(text)) flags.push("timing/availability objection");
  if (/meet in person|come (to|by)|office|in-person|physical meeting/.test(text)) flags.push("requested an in-person meeting");
  if (/who are you|don'?t know you|never heard/.test(text)) flags.push("trust/credibility objection");
  return flags.length ? flags.join("; ") : "none explicitly detected yet";
}

function relativeTime(ts: string): string {
  if (!ts || ts === "0" || ts === "zzz" || ts.endsWith("a")) return "";
  try {
    const diff = Date.now() - new Date(ts).getTime();
    if (isNaN(diff) || diff < 0) return "";
    const minutes = Math.floor(diff / 60000);
    const hours = Math.floor(diff / 3600000);
    const days = Math.floor(diff / 86400000);
    if (minutes < 2) return "just now";
    if (minutes < 60) return `${minutes}min ago`;
    if (hours < 24) return `${hours}h ago`;
    if (days === 1) return "yesterday";
    return `${days} days ago`;
  } catch { return ""; }
}

export function formatConversationLog(lead: Lead): string {
  // Keep the historical anchors distinct from the subsequent append-only
  // thread.  Sales Brain needs to know what opened the conversation, what the
  // lead first said, and what happened after that.
  const parts: string[] = [];
  if (lead.dmText) parts.push(`=== ORIGINAL YOUR DM ===\n${lead.dmText}`);
  if (lead.prospectInitialResponse) parts.push(`=== THEIR INITIAL RESPONSE ===\n${lead.prospectInitialResponse}`);
  const anchorTexts = new Set([lead.dmText, lead.prospectInitialResponse].filter(Boolean));
  const recordedMessages = (lead.conversationLog || [])
    .filter(entry => entry.type === "dm" || entry.type === "reply")
    .filter(entry => !anchorTexts.has(entry.text))
    .sort((a, b) => a.ts.localeCompare(b.ts))
    .slice(-60)
    .map(entry => `[${entry.ts} — ${entry.direction || (entry.type === "reply" ? "inbound / LEAD" : "outbound / DFQ LABS")} — ${entry.label || "Recorded message"}]: ${entry.text}`);
  if (recordedMessages.length > 0) {
    parts.push(`=== LATEST THREAD: SUBSEQUENT MESSAGES (oldest to newest) ===\n${recordedMessages.join("\n")}`);
  } else if (!lead.prospectInitialResponse && lead.prospectLatestResponse) {
    // Compatibility for records created before the append-only thread existed.
    parts.push(`=== LATEST THREAD: LEGACY MESSAGE ===\n${lead.prospectLatestResponse}`);
  }
  if (parts.length === 0) return "No conversation yet — this is the first outbound touch to this lead.";
  return parts.join("\n");
}

export interface ResearchFinding {
  status: "VERIFIED" | "INFERRED" | "UNKNOWN";
  label: string;
  detail: string;
  source?: string;
  confidence?: "high" | "medium" | "low";
}

export function buildSalesIntelligenceContext(lead: Lead, research: ResearchFinding[] = []): string {
  const value = SERVICE_VALUE[lead.service] || 0;
  const score = scoreLead(lead);
  const daysSinceContact = lead.lastContacted ? daysSince(lead.lastContacted) : null;
  const hoursAwaitingReply = lead.awaitingReplySince ? hoursSince(lead.awaitingReplySince) : null;

  const verified = research.filter(r => r.status === "VERIFIED");
  const inferred = research.filter(r => r.status === "INFERRED");
  const unknown = research.filter(r => r.status === "UNKNOWN");

  const researchBlock = research.length > 0
    ? `=== PUBLIC RESEARCH STATUS ===
${verified.map(r => `VERIFIED: ${r.label} — ${r.detail}${r.source ? ` (${r.source})` : ""}`).join("\n") || "None"}
${inferred.length ? `\nINFERRED: ${inferred.map(r => `${r.label} — ${r.detail}`).join("; ")}` : ""}
${unknown.length ? `\nUNKNOWN: ${unknown.map(r => `${r.label} — ${r.detail}`).join("; ")}` : ""}
=== END RESEARCH ===`
    : "=== PUBLIC RESEARCH STATUS ===\nNo public research was verified in this session. The system is using CRM, conversation, and DFQ Labs knowledge only.\n=== END RESEARCH ===";

  return `=== SALES INTELLIGENCE CONTEXT ===
Lead: ${lead.name || "Unknown"} — ${lead.company || "Unknown company"}
Client archetype: ${lead.clientType || "Real Estate Developer"}
Service under discussion: ${lead.service} (value ${value ? "₦" + value.toLocaleString() : "unknown"}/mo)
Assigned specialist: ${lead.assignedTo || "Unassigned"}
CRM quality score: ${score}
Days since we last contacted them: ${daysSinceContact ?? "n/a"}
Hours currently awaiting their reply: ${hoursAwaitingReply !== null && !Number.isNaN(hoursAwaitingReply) ? Math.round(hoursAwaitingReply) : "n/a"}
Current pipeline stage: ${lead.status || "New"}
Current objective: ${stageObjective(lead.status || "New")}
Internal notes: ${lead.notes || "none"}

${researchBlock}

=== FACT SAFETY ===
Use VERIFIED facts as the primary basis for any recommendation.
Use INFERRED observations only as clearly labeled hypotheses.
Treat UNKNOWN items as unverified and do not present them as fact.
=== END FACT SAFETY ===
=== END SALES INTELLIGENCE CONTEXT ===`;
}

export function buildLeadContext(lead: Lead): string {
  const value = SERVICE_VALUE[lead.service] || 0;
  const score = scoreLead(lead);
  const daysSinceContact = lead.lastContacted ? daysSince(lead.lastContacted) : null;
  const hoursAwaitingReply = lead.awaitingReplySince ? hoursSince(lead.awaitingReplySince) : null;

  // Inject readable attachment content so the AI can reference exchanged documents.
  // Content is optional — it is stored separately and only present when enriched
  // on demand (e.g. the server-side value-DM pipeline). When absent, the
  // attachment is still listed by metadata so the AI knows it exists.
  const textAttachments = (lead.attachments || []).filter(a =>
    (a.mimeType.startsWith("text/") || a.mimeType === "application/json") && a.content
  );
  const binaryAttachments = (lead.attachments || []).filter(a =>
    !((a.mimeType.startsWith("text/") || a.mimeType === "application/json") && a.content)
  );
  const attachmentBlock = [
    textAttachments.length > 0
      ? `=== ATTACHED FILES (readable) ===\n` + textAttachments.map(a => {
          const c = a.content || "";
          return `--- ${a.name} (${a.mimeType}) ---\n${c.length > 4000 ? c.slice(0, 4000) + "\n[truncated]" : c}`;
        }).join("\n\n")
      : "",
    binaryAttachments.length > 0
      ? `=== ATTACHED FILES (binary — not readable but on file) ===\n` +
        binaryAttachments.map(a => `- ${a.name} (${a.mimeType}, ${(a.size / 1024).toFixed(0)} KB)`).join("\n")
      : "",
  ].filter(Boolean).join("\n\n");

  const intelligenceContext = buildSalesIntelligenceContext(lead);
  const harryMemoryContext = buildHarryMemoryContext(lead);

  return `${intelligenceContext}

${harryMemoryContext}

=== CRM CONTEXT ===
Lead ID: ${lead.id}
Contact name: ${lead.name || "Unknown"}
Company: ${lead.company || "Unknown company"}
Phone: ${lead.phone || "not recorded"}
WhatsApp: ${lead.whatsapp || "not recorded"}
Instagram: ${lead.instagram || "not recorded"}
Email: ${lead.email || "not recorded"}
Client archetype: ${lead.clientType || "Real Estate Developer"}
Service under discussion: ${lead.service} (value ${value ? "₦" + value.toLocaleString() : "unknown"}/mo)
Assigned specialist: ${lead.assignedTo || "Unassigned"}
Lead source: ${lead.source || "not recorded"}
Priority: ${lead.priority || "not recorded"}
Meeting scheduled: ${lead.meetingScheduledAt || "none"}
Meeting preparation: ${lead.meetingPrepNote || "none"}
Last meaningful touchpoint: ${lead.lastMeaningfulTouchpoint || "none"}
Beta candidate: ${lead.betaCandidate ? "yes" : "no"}
AI classification: ${lead.aiBucket || "unclassified"}${lead.aiReason ? ` — ${lead.aiReason}` : ""}
AI next action / schedule: ${lead.aiNextAction || lead.autoFollowUpReason || "none"}${lead.autoFollowUpDate ? ` (date: ${lead.autoFollowUpDate})` : ""}
Days since we last contacted them: ${daysSinceContact ?? "n/a"}
Hours currently awaiting their reply: ${hoursAwaitingReply !== null && !Number.isNaN(hoursAwaitingReply) ? Math.round(hoursAwaitingReply) : "n/a"}
Internal notes: ${lead.notes || "none"}

=== CONVERSATION THREAD ===
${formatConversationLog(lead)}
=== PREVIOUS OUTBOUND RECORDS (latest 40; full ledger remains persisted) ===
${(lead.outboundMessages || []).length
  ? [
      ((lead.outboundMessages || []).length > 40 ? `[${(lead.outboundMessages || []).length - 40} older outbound record(s) omitted from this prompt; consult the rolling relationship summary and persisted ledger.]` : ""),
      ...(lead.outboundMessages || []).slice(-40).map(message => `[${message.status}] ${message.sentAt || message.generatedAt} — ${message.messageType} via ${message.source}: ${message.messageText}`)
    ].filter(Boolean).join("\n")
  : "No persisted outbound records."}
${attachmentBlock ? "\n" + attachmentBlock + "\n" : ""}=== END CONTEXT ===`;
}

// ─────────────────────────────────────────────────────────────────────────
// MULTI-STEP REASONING PIPELINE
// The AI is not a chatbot — it is DFQ Labs' Head of Sales deciding the single
// best next action for a lead. Every message-writing feature (Draft DM,
// Suggest Reply, AI Coach Follow-Up) runs through this pipeline instead of a
// single prompt:
//   1. Context Reader     — gather everything the CRM knows (buildLeadContext)
//   2. Timeline Builder    — deterministically reconstruct what has/hasn't happened
//   3. Stage Detector      — the lead's canonical CRM stage (never renamed)
//   4. Objective Planner   — exactly one objective per stage (stageObjective)
//   5. Strategy Generator  — one AI call producing structured executive reasoning
//   6. DM Writer           — a second AI call that receives ONLY the structured
//                            strategy (never raw notes/conversation dump) and writes
//   7. Quality Checker     — a third AI call that grades the draft against a
//                            checklist and triggers exactly one regeneration if it fails
// ─────────────────────────────────────────────────────────────────────────

// STEP 2 — Timeline Builder (deterministic, no AI call). Reconstructs what has
// and has not happened so the model can never claim something occurred (or
// didn't) that contradicts the CRM.
export interface TimelineEvent { key: string; label: string; occurred: boolean; }

export function buildTimeline(lead: Lead): TimelineEvent[] {
  const hasReplied = !!(lead.prospectInitialResponse || lead.prospectLatestResponse) ||
    (lead.conversationLog || []).some(l => l.type === "reply") ||
    !["New", "DM Sent"].includes(lead.status);
  const auditRequested = ["Audit Requested", "Audit Delivered", "Value Given", "Discovery Call Booked", "Discovery Call Done", "Proposal Sent", "Closed"].includes(lead.status);
  const auditDelivered = ["Audit Delivered", "Value Given", "Discovery Call Booked", "Discovery Call Done", "Proposal Sent", "Closed"].includes(lead.status);
  const appointmentBooked = !!lead.meetingScheduledAt || ["Discovery Call Booked", "Discovery Call Done", "Proposal Sent", "Closed"].includes(lead.status);
  const discoveryCallDone = ["Discovery Call Done", "Proposal Sent", "Closed"].includes(lead.status);
  const proposalSent = ["Proposal Sent", "Closed"].includes(lead.status);
  const priceObjectionRaised = /price|expensive|cost|budget|afford|₦/i.test(`${lead.notes || ""} ${lead.prospectLatestResponse || ""}`);

  return [
    { key: "outreach", label: "First outreach sent", occurred: !!lead.dmText || lead.status !== "New" },
    { key: "replied", label: "Prospect has replied at least once", occurred: hasReplied },
    { key: "auditRequested", label: "Audit was requested", occurred: auditRequested },
    { key: "auditDelivered", label: "Audit was delivered", occurred: auditDelivered },
    { key: "appointmentBooked", label: "Discovery call was booked", occurred: appointmentBooked },
    { key: "discoveryCallDone", label: "Discovery call has taken place", occurred: discoveryCallDone },
    { key: "proposalSent", label: "Proposal was sent", occurred: proposalSent },
    { key: "priceObjection", label: "A price/budget objection was raised", occurred: priceObjectionRaised },
    { key: "won", label: "Deal closed — now a client", occurred: lead.status === "Closed" },
    { key: "lost", label: "Lead marked lost", occurred: lead.status === "Lost" },
  ];
}

function formatTimeline(events: TimelineEvent[]): string {
  return events.map(e => `${e.occurred ? "✓" : "✗"} ${e.label}`).join("\n");
}

// Anything already completed that a re-pitch would embarrassingly repeat.
function neverMentionAgain(events: TimelineEvent[]): string[] {
  const has = (k: string) => events.find(e => e.key === k)?.occurred;
  const flags: string[] = [];
  if (has("auditDelivered")) flags.push("Do not offer or re-explain the audit — it has already been delivered.");
  if (has("appointmentBooked")) flags.push("Do not ask to book a discovery call again — one is already booked or has happened.");
  if (has("proposalSent")) flags.push("Do not re-introduce the offer from scratch — a proposal has already been sent.");
  if (has("outreach") && !has("replied")) flags.push("Do not reintroduce yourself or restate the opening pitch verbatim — this is a follow-up to an existing outreach.");
  return flags;
}

// STEP 3/4 — Stage Detector & Objective Planner: the CRM's stored `status` IS
// the canonical stage (never renamed), and stageObjective() above already
// enforces exactly one objective per stage.

// STEP 5 — Strategy Generator (AI call #1 of the pipeline).
export interface Strategy {
  currentStage: string;
  nextObjective: string;
  reasoning: string;
  risk: string;
  confidence: string;
  emotion: string;
  keyFacts: string;
  neverMention: string;
}

function buildStrategyPrompt(lead: Lead, task: string, events: TimelineEvent[], neverMention: string[]): string {
  return `You are the Head of Sales at DFQ Labs. Do NOT write any outward-facing message — produce ONLY the internal executive reasoning and strategy for this lead. This briefing will be handed to a separate DM Writer module that has no other access to this CRM data, so be precise and complete.

TASK CONTEXT: ${task}

=== VERIFIED TIMELINE (ground truth — never contradict this) ===
${formatTimeline(events)}
${neverMention.length ? `\nNEVER MENTION AGAIN:\n${neverMention.map(n => `- ${n}`).join("\n")}` : ""}

Before answering, silently work through: what has happened, what has NOT happened, the biggest opportunity right now, the biggest risk, what should never be mentioned again, what emotion the prospect is likely feeling based on their actual language, and the single highest-probability next move.

Then output in EXACTLY this format, nothing else:
Current Stage: [the lead's actual current CRM stage]
Next Objective: [the single correct objective for this stage — never more than one]
Reasoning: [2-3 sentences explaining why this is the correct next action]
Risk: [the biggest concrete risk — silence, objection, re-pitching something already done, etc.]
Confidence: [percentage]
Emotion: [1 short phrase describing the prospect's likely current emotional state]
KeyFacts: [1-3 short, specific, real facts or quotes from the conversation history below worth grounding the message in, semicolon separated — never invent facts not present below]

${buildLeadContext(lead)}`;
}

function parseStrategy(raw: string, neverMention: string[]): Strategy {
  const grab = (label: string) => {
    const m = raw.match(new RegExp(`${label}:\\s*(.+)`, "i"));
    return m ? m[1].trim() : "";
  };
  return {
    currentStage: grab("Current Stage"),
    nextObjective: grab("Next Objective"),
    reasoning: grab("Reasoning"),
    risk: grab("Risk"),
    confidence: grab("Confidence"),
    emotion: grab("Emotion"),
    keyFacts: grab("KeyFacts"),
    neverMention: neverMention.join("; "),
  };
}

export async function runStrategyGenerator(lead: Lead, task: string): Promise<Strategy> {
  const events = buildTimeline(lead);
  const neverMention = neverMentionAgain(events);
  // Free-tier OpenRouter reasoning models deduct hidden "thinking" tokens from
  // max_tokens before writing visible content — a low budget here cuts the
  // structured fields off mid-way (Risk/Confidence going blank). 800 leaves
  // real headroom; the server-side retry-on-truncation logic is a backstop.
  const raw = await runAI(buildStrategyPrompt(lead, task, events, neverMention), 800);
  return parseStrategy(raw, neverMention);
}

// ─── Context from a prior generation cycle (summary + previous drafts) ──────
export interface DraftContext {
  summary?: string;         // prospect position summary the specialist confirmed
  originalDraft?: string;   // first AI draft before QA
  adjustedDraft?: string;   // QA-adjusted version (if one was produced)
}

// STEP 6 — DM Writer (AI call #2). Receives ONLY the structured strategy —
// never the raw CRM notes or conversation dump — plus the minimal identity
// fields needed to address the prospect correctly.
// priorContext is threaded in when the specialist clicks "Regenerate" after QA,
// so the new draft improves on both previous versions rather than starting cold.
function buildDMWriterPrompt(lead: Lead, strategy: Strategy, styleInstructions: string, priorContext?: DraftContext): string {
  let priorBlock = "";
  if (priorContext) {
    const parts: string[] = [];
    if (priorContext.summary) parts.push(`SPECIALIST-CONFIRMED SUMMARY OF PROSPECT'S POSITION:\n${priorContext.summary}`);
    if (priorContext.originalDraft) parts.push(`ORIGINAL DRAFT (first attempt — do not repeat its mistakes):\n${priorContext.originalDraft}`);
    if (priorContext.adjustedDraft) parts.push(`QA-ADJUSTED DRAFT (improved version — build on its strengths, fix remaining issues):\n${priorContext.adjustedDraft}`);
    if (parts.length > 0) {
      priorBlock = `\n=== IMPROVEMENT CONTEXT (use this to write a BETTER version) ===\n${parts.join("\n\n")}\nWrite an improved draft that takes the strongest elements of the above and fixes any remaining problems. Do NOT repeat phrases verbatim from either draft.\n=== END IMPROVEMENT CONTEXT ===\n`;
    }
  }

  const conversationThread = formatConversationLog(lead);

  return `You are Alex, writing directly to this prospect. You have the strategy briefing from your sales strategist AND the actual conversation thread below. Write ONLY the outward-facing message. Do not restate, quote, or reference the briefing itself.

=== STRATEGY BRIEFING ===
Lead name: ${lead.name || lead.company || "the prospect"}
Company: ${lead.company || "n/a"}
Client archetype: ${lead.clientType || "Real Estate Developer"}
Current Stage: ${strategy.currentStage || lead.status}
Next Objective (pursue ONLY this): ${strategy.nextObjective || stageObjective(lead.status)}
Reasoning: ${strategy.reasoning || "n/a"}
Prospect's likely emotion: ${strategy.emotion || "n/a"}
Key facts to ground the message in: ${strategy.keyFacts || "none available — do not invent any"}
${strategy.neverMention ? `Never mention again: ${strategy.neverMention}` : ""}
=== END BRIEFING ===${priorBlock}

=== ACTUAL CONVERSATION THREAD (ground your message in this — never invent facts not present here) ===
${conversationThread}
=== END CONVERSATION ===

${styleInstructions}`;
}

// STEP 7 — Quality Checker (AI call #3). Grades the draft; on failure, the
// pipeline regenerates exactly once with the failure reason as a fix instruction.
export interface QualityResult { pass: boolean; reason: string; }

export function validateValueDM(message: string): { pass: boolean; reason: string } {
  const text = message.replace(/\s+/g, " ").trim();
  if (!text) return { pass: false, reason: "empty value DM" };

  const noCtaPatterns = [
    /would you like/i,
    /let me know if/i,
    /could we/i,
    /book a call/i,
    /schedule a call/i,
    /reply if/i,
    /send me a message/i,
    /drop me a message/i,
    /visit .*website/i,
    /check out .*website/i,
    /i can help you/i,
    /would love to/i,
    /interested in/i,
    /let's talk/i,
    /happy to chat/i,
  ];

  const hit = noCtaPatterns.find(pattern => pattern.test(text));
  if (hit) {
    return { pass: false, reason: "value DM contains a call-to-action or sales ask" };
  }

  const salesyPatterns = [
    /we help .*real estate/i,
    /our service/i,
    /we specialize in/i,
    /we can help you grow/i,
    /book a free consult/i,
    /let's discuss/i,
  ];

  if (salesyPatterns.some(pattern => pattern.test(text))) {
    return { pass: false, reason: "value DM reads like a sales pitch" };
  }

  return { pass: true, reason: "" };
}

async function runQualityChecker(message: string, strategy: Strategy): Promise<QualityResult> {
  const prompt = `You are a strict sales quality checker. Answer with EXACTLY one line: "PASS" or "FAIL: <one short reason>".

The message FAILS if ANY of these are true:
- It mentions or offers something listed under "Never mention again" below.
- It confuses who is DFQ Labs vs. the prospect, or addresses the wrong person.
- It pursues a different or additional objective than "${strategy.nextObjective}".
- It sounds generic, robotic, or like AI marketing copy rather than an experienced consultant.
- It states a fact as true that is not present in "Key facts" below.

Never mention again: ${strategy.neverMention || "none"}
Key facts: ${strategy.keyFacts || "none"}
Objective: ${strategy.nextObjective || "none"}

MESSAGE:
"""
${message}
"""`;
  // A tiny budget here risks the same hidden-reasoning truncation as the
  // Strategy Generator — 200 leaves enough headroom for a one-line verdict.
  const verdict = await runAI(prompt, 200);
  const fail = /^FAIL/i.test(verdict.trim());

  if (!fail && /value/i.test((strategy.nextObjective || "").toLowerCase()) || /value/i.test((strategy.currentStage || "").toLowerCase())) {
    const valueCheck = validateValueDM(message);
    if (!valueCheck.pass) {
      return { pass: false, reason: valueCheck.reason };
    }
  }

  return { pass: !fail, reason: fail ? verdict.replace(/^FAIL:?\s*/i, "").trim() : "" };
}

// Orchestrator — runs the full 7-step pipeline and returns the message with
// its strategy readout appended (matches the existing "---STRATEGY---" UI convention).
// priorContext is passed on regeneration cycles so the DM Writer can improve on
// previous drafts rather than starting from scratch.
export async function runSalesPipeline(lead: Lead, task: string, styleInstructions: string, maxTokens = 900, priorContext?: DraftContext): Promise<string> {
  const strategy = await runStrategyGenerator(lead, task);

  const draft = (fix?: string) => runAI(
    buildDMWriterPrompt(lead, strategy, fix ? `${styleInstructions}\n\nIMPORTANT FIX (a quality check flagged the previous draft): ${fix}` : styleInstructions, priorContext),
    maxTokens
  );

  let message = await draft();
  const check = await runQualityChecker(message, strategy);
  if (!check.pass) {
    message = await draft(check.reason);
  }

  const strategyBlock = `Current Stage: ${strategy.currentStage || lead.status}
Next Objective: ${strategy.nextObjective}
Reasoning: ${strategy.reasoning}
Risk: ${strategy.risk}
Confidence: ${strategy.confidence}`;

  return `${message}\n\n---STRATEGY---\n${strategyBlock}`;
}

export function followUpWriteInstructions(): string {
  return `You are Alex from DFQ Labs writing directly to this prospect on WhatsApp or Instagram DM.

WHO WE ARE:
DFQ Labs helps real estate developers, construction firms, and property companies build a client acquisition system using biopsychology, content positioning, and trust strategies. We are not a generic marketing agency. We do real research on every brand before reaching out. We are specific, credible, and calm — never salesy.

OUR EXACT SALES PROCESS (know this cold — never jump stages):
1. Cold DM: "Hey, I'm Alex from DFQ Labs. I spent some time on your page and noticed a positioning gap that could be limiting the quality of buyer inquiries your content attracts. I did a quick breakdown showing what I mean and how I'd fix it. Want me to send it over?"
2. They reply positively → confirm you're sending the free video audit
3. Send the audit → at the end of the video you say: "if you'd like to go deeper into this, just reply 'let's talk'"
4. They say "let's talk" → book a discovery call (no pitch yet, just a conversation)
5. Discovery call → understand their situation, see if they're a fit, let the conversation lead naturally
6. Post-call → proposal if appropriate → close

HOW TO WRITE (this is the most important part — read every word):
- Read the conversation thread. Your message must feel like the next natural sentence in THAT specific conversation, not a template.
- Write exactly how Alex texts a peer: short, direct, calm, specific. Not a marketer. Not a robot. A person.
- Match their energy. If they're casual, be casual. If they're formal, be professional but still warm.
- ONE ask per message. Low friction. Never ask for a call until they've seen the audit and responded positively.
- If days or weeks have passed, just pick up the thread naturally — no apologizing, no "I was just checking in."
- Ground every message in something specific from their conversation or business — never write something generic that could apply to anyone.
- FORBIDDEN words: "I hope", "I trust", "excited to", "leverage", "synergy", "holistic", "elevate", "delve", "revolutionize", "touch base", "circle back", "value-add", "game-changer". Never open with a compliment.
- Length: 2-4 sentences. Never more. Zero emojis. Zero exclamation marks.
- Output ONLY the message. Nothing else. No labels, no quotes around it, no explanation.`;
}

/** Browser adapter for the server-owned Sales Brain. */
async function runAuthoritativeSalesBrain(leadId: string, task: string, requestedMessageType = "FOLLOW_UP") {
  const response = await fetch("/api/sales-brain", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ leadId, task, requestedMessageType }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || !payload.brain) throw new Error(payload.error || "Could not generate a Sales Brain recommendation.");
  return payload.brain;
}

export async function runFollowUpReply(lead: Lead, priorContext?: DraftContext): Promise<string> {
  // If a prospect summary was confirmed by the specialist, prepend it to the task
  // description so the Strategy Generator and DM Writer are both aligned with what
  // the specialist verified before clicking "Yes — Generate DM".
  let task = "Draft the next outbound follow-up message to this lead.";
  if (priorContext?.summary) {
    task = `Draft the next outbound follow-up message to this lead. The outreach specialist reviewed the conversation and confirmed this summary of the prospect's current position: "${priorContext.summary}" — treat this as ground truth for where the prospect is right now.`;
  }
  if (typeof window !== "undefined") {
    const brain = await runAuthoritativeSalesBrain(lead.id, task, "FOLLOW_UP");
    return `${brain.message}\n\n---STRATEGY---\nCurrent Stage: ${brain.salesStage}\nNext Objective: ${brain.primaryObjective}\nReasoning: ${brain.strategicReason}\nRisk: ${brain.riskLevel}\nConfidence: ${brain.confidence}`;
  }
  return runSalesPipeline(lead, task, followUpWriteInstructions(), 900, priorContext);
}

// ─── Prospect Position Summary — Step 1 of the two-step DM generation flow ──
// Reads the conversation thread and produces a short human-readable summary of
// where the prospect is in the buyer journey. The outreach specialist reads and
// confirms this before the DM is actually generated (step 2).
export async function runProspectSummary(lead: Lead): Promise<string> {
  const sender = lead.assignedTo || "a DFQ Labs team member";
  const prompt = `You are a senior sales analyst reviewing a WhatsApp/Instagram DM conversation thread.

${buildLeadContext(lead)}

Based on the CRM context and conversation thread above, write a short, clear 3-4 sentence summary so the outreach specialist can quickly verify the situation before a reply is drafted.

Cover exactly:
1. Who sent the initial outreach (use the assigned specialist name "${sender}" if present, otherwise "the DFQ Labs team")
2. What the prospect's last message said or what their current stance is
3. What their emotional state or level of interest appears to be
4. What the correct single next move is to advance this conversation

Format as a clean paragraph — no bullet points, no headers, no labels. Sound like a sharp sales manager briefing their team member in 3-4 sentences. Write ONLY the summary, nothing else.`;

  return runAI(prompt, 400);
}

export function quickReplyWriteInstructions(waitHours: number): string {
  const timeContext = waitHours < 6
    ? `They sent this ${waitHours} hours ago — reply as if continuing an active, warm conversation.`
    : waitHours < 24
    ? `They sent this ${waitHours} hours ago. Pick up the thread naturally.`
    : waitHours < 72
    ? `They sent this ${Math.round(waitHours / 24)} days ago. Open with something that re-establishes warmth and picks up where you left off — not apologetic, not dramatic, just natural.`
    : `They sent this ${Math.round(waitHours / 24)} days ago. Re-engage warmly. Do not guilt-trip them for the gap. Bring a specific, new angle or reference something concrete from the prior conversation to make re-engagement feel natural and valuable.`;
  return `${timeContext}

Write a warm, punchy, extremely natural response that continues the dialog and pursues ONLY the objective in your briefing above.
- NEVER be pushy or desperate. Treat the prospect with complete respect — they owe you nothing.
- No emojis. No clichés. No AI buzzwords. Zero exclamation marks.
- Maximum 3 sentences.
- Output ONLY the message — no strategy explanation, that is appended separately.`;
}

export async function runQuickReply(lead: Lead, waitHours: number): Promise<string> {
  // Kept short in the prompt instructions ("max 3 sentences"), but the token
  // budget itself needs headroom for hidden reasoning tokens (see
  // runStrategyGenerator) or short replies truncate mid-sentence too.
  const task = `Reply to this waiting prospect who has been waiting ${waitHours} hours.`;
  if (typeof window !== "undefined") {
    const brain = await runAuthoritativeSalesBrain(lead.id, task, "RESPONSE_DM");
    return `${brain.message}\n\n---STRATEGY---\nCurrent Stage: ${brain.salesStage}\nNext Objective: ${brain.primaryObjective}\nReasoning: ${brain.strategicReason}`;
  }
  return runSalesPipeline(lead, task, quickReplyWriteInstructions(waitHours), 600);
}

// ─── Funnel path shared by every DM/follow-up prompt ───────────────────────
export const FUNNEL_PATH = `Funnel Path (move the lead from their CURRENT stage to the next):
- New -> DM Sent (high-relevance real estate acquisition hook)
- DM Sent -> Replied (warm nudge following up on the hook)
- Replied -> Audit Requested (pitch a free 2-minute content-to-inbox audit showing views vs inbound conversion bottleneck)
- Audit Requested -> Audit Delivered (present custom insights/audit deliverable with a bottleneck diagnosis)
- Audit Delivered -> Discovery Call Booked (propose a 10-minute discovery call)
- Discovery Call Booked/Done -> Proposal Sent (present partnership terms / Beta program)
- Proposal Sent -> Closed (close the deal, address commitment fee/terms)`;

// ─── Prompt builders — one per AI feature ──────────────────────────────────
export function buildFollowUpPrompt(lead: Lead): string {
  return `Determine the exact current stage of this prospect from the CRM context and conversation history, then write an extremely personalized, high-converting outbound message that moves them from their CURRENT stage ("${lead.status}") to the next natural step in our DFQ Labs buyer funnel.

${FUNNEL_PATH}

Requirements:
1. Sound like a sales strategist with 20+ years of experience closing high-ticket deals — composed, direct, zero fluff, zero desperation.
2. Target their exact Abuja client archetype (${lead.clientType}). Ground every line in something specific from the CRM context or conversation history below — never generic.
3. Length: 120-250 words. Do not pad with filler, but do not truncate — write the complete message, fully formed, from an appropriate opener through the specific next-step ask.
4. No emojis. No clichés or AI buzzwords.
5. Write the message first, then on a new line "---STRATEGY---" followed by 2-3 sentences explaining the buyer-psychology reasoning behind this message and why this is the correct next step.

${buildLeadContext(lead)}`;
}

export function buildAuditPrompt(lead: Lead): string {
  return `Write a compelling, hyper-targeted 120-220 word message offering a FREE visual Content Audit Breakdown of their social media vs their buyer inbox conversion. Target their archetype's exact pain point (developer off-plan pressure, realtor personal brand differentiation, architecture/construction delivery credibility). Sound like a 20+ year sales strategist — direct, conversational, zero fluff. No emojis. Output the message first, then "---STRATEGY---" and 2-3 sentences of reasoning.

${buildLeadContext(lead)}`;
}

export function buildObjectionsPrompt(lead: Lead): string {
  return `Predict the top 3 objections this Abuja real estate client is most likely to raise given the CRM context and conversation history (e.g. "we already have an agency", "pricing", "does this actually work"), and write exact, word-for-word, natural rebuttals for each — grounded in Abuja market dynamics and this specific lead's history. Keep each rebuttal sharp and powerful.

${buildLeadContext(lead)}`;
}

export function buildClosingPlanPrompt(lead: Lead): string {
  return `Write a sharp 60-day closing plan for this lead, tailored to their client archetype's typical decision cycle and grounded in their specific CRM history. Provide highly tactical recommendations for closing them into our Beta Partnership Program (60 days at no cost, ₦100,000 commitment fee). Provide actions at each stage.

${buildLeadContext(lead)}`;
}

export function buildClosingDMPrompt(lead: Lead): string {
  return `You are Alex from DFQ Labs writing a closing DM directly to this prospect on WhatsApp or Instagram DM.

This lead is at a point where the goal is to close them — either into our paid service or the Beta Partnership Program (60 days fully managed at no cost, only ₦100,000 commitment fee to verify alignment).

Write ONE powerful, short closing message (2-4 sentences max). Requirements:
- Address any known objections from the conversation naturally — never pretend they weren't raised.
- Offer a clear, easy YES — make the next step feel like a no-brainer.
- Sound like a confident advisor, not a desperate salesperson.
- Zero emojis. Zero exclamation marks. Zero AI buzzwords.
- If the Beta Program is the right fit, introduce or restate it cleanly.
- Output ONLY the message. No labels. No strategy block.

${buildLeadContext(lead)}`;
}

export function buildFollowUpDMPrompt(lead: Lead): string {
  return `You are Alex from DFQ Labs writing a follow-up DM to this prospect on WhatsApp or Instagram DM.

This is a direct follow-up in an active conversation. Do NOT restart the relationship or reintroduce yourself.

Write ONE focused follow-up message (2-4 sentences). Requirements:
- Pick up exactly where the last exchange left off.
- Pursue ONLY the single correct next objective for this lead's current stage.
- Refer to something specific from their conversation history — never generic.
- Zero emojis. Zero exclamation marks. Zero AI buzzwords.
- Output ONLY the message. No labels. No explanation.

${buildLeadContext(lead)}`;
}

// ─── Pipeline-wide context & prompts ────────────────────────────────────────
export function buildPipelineContext(leads: Lead[]): string {
  const active = leads.filter(l => !["Closed", "Lost"].includes(l.status));
  const byStage: Record<string, number> = {};
  active.forEach(l => { byStage[l.status] = (byStage[l.status] || 0) + 1; });
  const stageBreakdown = Object.entries(byStage).map(([s, c]) => `${s}: ${c}`).join(", ") || "no active leads";

  const stale = [...active].filter(l => l.lastContacted && daysSince(l.lastContacted) >= 5)
    .sort((a, b) => daysSince(b.lastContacted) - daysSince(a.lastContacted)).slice(0, 5);
  const highValueInactive = active.filter(l => (SERVICE_VALUE[l.service] || 0) >= 500000 && l.lastContacted && daysSince(l.lastContacted) >= 3);
  const awaitingReply = active.filter(l => l.awaitingReplySince && hoursSince(l.awaitingReplySince) >= 24);
  const atRisk = active.filter(l => l.aiBucket === "Cold" || (l.status === "Proposal Sent" && l.lastContacted && daysSince(l.lastContacted) >= 2));
  const totalWeighted = active.reduce((sum, l) => sum + (SERVICE_VALUE[l.service] || 0) * (STAGE_PROBABILITY[l.status] || 0), 0);
  const bySpecialist: Record<string, number> = {};
  active.forEach(l => { const k = l.assignedTo || "Unassigned"; bySpecialist[k] = (bySpecialist[k] || 0) + 1; });

  return `=== PIPELINE SNAPSHOT ===
Total active leads: ${active.length}. Closed: ${leads.filter(l => l.status === "Closed").length}. Lost: ${leads.filter(l => l.status === "Lost").length}.
Stage breakdown: ${stageBreakdown}
Load by specialist: ${Object.entries(bySpecialist).map(([s, c]) => `${s}: ${c}`).join(", ") || "none"}
Stale leads (5+ days no contact, top 5 shown): ${stale.length ? stale.map(l => `${l.name || l.company} (${l.status}, ${daysSince(l.lastContacted)}d silent)`).join("; ") : "none"}
High-value leads gone quiet (₦500K+/mo, 3+ days no contact): ${highValueInactive.length ? highValueInactive.map(l => `${l.name || l.company} (${l.status})`).join("; ") : "none"}
Leads awaiting our reply 24h+: ${awaitingReply.length ? awaitingReply.map(l => `${l.name || l.company}`).join(", ") : "none"}
At-risk leads (cold classification or stalled proposal): ${atRisk.length ? atRisk.map(l => `${l.name || l.company} (${l.status})`).join(", ") : "none"}
Weighted pipeline value: ₦${Math.round(totalWeighted).toLocaleString()}
=== END SNAPSHOT ===`;
}

export function buildPipelinePrompt(leads: Lead[], roleContext?: string): string {
  return `Analyze this pipeline like a Chief Revenue Intelligence Officer with 20+ years running B2B sales teams. Cover, in this exact order, with a short header for each:
1. BOTTLENECKS — which stage(s) are weakest and why, grounded in the data below.
2. FOLLOW-UP TIMING — leads overdue for contact and the cost of waiting.
3. INACTIVE HIGH-VALUE LEADS — named leads worth immediate attention.
4. AT-RISK LEADS — named leads likely to go cold or be lost, and why.
5. RECOMMENDED ACTIONS${roleContext ? ` for ${roleContext}` : ""} — concrete, role-specific next actions.
6. THIS WEEK'S TOP 3 PRIORITIES — ranked by revenue impact.
7. REVENUE OPPORTUNITY — the fastest path to closing more weighted pipeline value.

Be specific with lead names from the data. Do not invent leads that are not in the snapshot below.
${buildPipelineContext(leads)}`;
}

export function buildCEOAdvisorPrompt(leads: Lead[], revenue: any, question?: string): string {
  const snapshot = buildPipelineContext(leads);
  // Clearly label the two different pipeline figures so the AI never conflates them.
  // RAW pipeline = sum of SERVICE_VALUE for all active leads (no probability weighting).
  // WEIGHTED pipeline = each lead's SERVICE_VALUE × STAGE_PROBABILITY (expected value).
  // The dashboard "PIPELINE VALUE" card shows the RAW figure; "WEIGHTED" is different.
  const active = leads.filter(l => !["Closed", "Lost"].includes(l.status));
  const rawPipeline = active.reduce((s, l) => s + (SERVICE_VALUE[l.service] || 0), 0);
  const revenueLine = `Revenue — guaranteed (closed): ₦${Math.round(revenue?.guaranteed || 0).toLocaleString()} | Raw pipeline (unweighted active leads): ₦${Math.round(rawPipeline).toLocaleString()} | Weighted pipeline (probability-adjusted): ₦${Math.round(revenue?.weighted || 0).toLocaleString()} | Likely (60%+ prob): ₦${Math.round(revenue?.likely || 0).toLocaleString()}. Do NOT present the raw pipeline and weighted pipeline as the same number — they are materially different.`;

  if (question && question.trim()) {
    return `You are reasoning as the Head of Sales for DFQ Labs, answering the founder's direct strategic question. Ground your answer strictly in the CRM data below — cite specific leads, numbers, or stages where relevant. Be direct, concise, and actionable. No generic advice that ignores the data.

When you reference any individual lead's next step, apply the same discipline used across the whole OS: each stage has exactly one objective, never suggest re-pitching or repeating a step a lead has already passed, and never invent facts about a lead that aren't in the snapshot below.

FOUNDER'S QUESTION: "${question.trim()}"

${snapshot}
${revenueLine}`;
  }

  return `Generate today's Daily CEO briefing for Alex, reasoning as his Head of Sales. Today is ${today()}. Give a direct focus map: if Alex only has two focused hours today, what should he work on first to optimize for audits watched, discovery calls booked, or beta partnership spots closed? Include specific lead names from the snapshot below.

${snapshot}
${revenueLine}

Format the output exactly:
CURRENT STATE: [one honest sentence on where we stand]
STRATEGIC FOCUS FOR TODAY: [the single highest-leverage task to spend 2 hours on]
WHY IT WINS: [1 line explaining the psychology]
CONVERSION HAZARD: [specific risk that could cost revenue today if ignored]`;
}

// ── DM Split-Test Analyzer ───────────────────────────────────────────────────
// Looks at closed leads to identify which DM patterns converted, then generates
// split-test variations the team can A/B test against future cold prospects.

export async function analyzeDMConversions(leads: Lead[]): Promise<string> {
  const closedLeads = leads.filter(l => l.status === "Closed" && (l.dmText || l.conversationLog?.length));
  const lostLeads = leads.filter(l => l.status === "Lost" && (l.dmText || l.conversationLog?.length));

  if (closedLeads.length === 0) {
    return "Not enough closed leads with DM data to run a conversion analysis. Close more deals first and log the DM threads.";
  }

  const closedSummary = closedLeads.slice(0, 12).map((l, i) =>
    `CLOSED #${i + 1}: ${l.name || l.company} (${l.clientType}, ${l.service})\nOpening DM: ${(l.dmText || "").slice(0, 300)}\nFirst reply: ${(l.prospectInitialResponse || "").slice(0, 200)}`
  ).join("\n\n");

  const lostSummary = lostLeads.slice(0, 6).map((l, i) =>
    `LOST #${i + 1}: ${l.name || l.company} (${l.clientType})\nOpening DM: ${(l.dmText || "").slice(0, 200)}`
  ).join("\n\n");

  const prompt = `You are DFQ Labs' Head of Growth analysing real outreach data to identify what makes our opening DMs convert.

CLOSED/WON LEADS (these opened → booked → closed):
${closedSummary}

${lostLeads.length > 0 ? `LOST/DEAD LEADS (these didn't convert):\n${lostSummary}` : ""}

Your job:
1. PATTERN ANALYSIS — In 3-5 bullet points, identify the specific language patterns, structures, or approaches that appear in the winning DMs but not the losing ones. Be concrete — cite exact phrases or sentence structures where possible.
2. WINNING DM FORMULA — Write out the structural formula (not a template, a formula) that these winning DMs share.
3. WHAT TO KILL — Identify any patterns in lost leads that should be avoided.
4. SPLIT-TEST VARIATIONS — Generate 3 distinct DM variations (each 2-4 sentences) for a cold real estate developer prospect, based on the winning patterns. Label them Variant A, Variant B, Variant C. Make them genuinely different in angle, not just word-swapped.

Write in plain text only. No markdown. No bullet point symbols. Use numbered lists only.`;

  return runAI(prompt, 1400);
}

export async function generateDMVariations(angle: string, lead: Lead): Promise<string> {
  const prompt = `You are DFQ Labs' best copywriter. Generate 3 split-test DM variations for this specific prospect.

${buildLeadContext(lead)}

Angle to test: ${angle}

Rules:
- Each variation must be 2-4 sentences max
- Zero emojis. Zero exclamation marks. Zero AI buzzwords
- Each should feel genuinely different in hook, tone, or psychological angle — not just word-swapped
- Output ONLY the three messages. Label them Variant A, Variant B, Variant C. No explanation.`;

  return runAI(prompt, 600);
}
