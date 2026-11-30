import { validateOutboundPolicy } from "./outboundPolicy.js";
import { validateGeneratedLinkedInDraft } from "./linkedin.js";

export interface AgentSandboxEvaluation {
  passed: boolean;
  checks: string[];
  failures: string[];
  outputPreview: string;
}

/** Deterministic checks applied to a model-generated sandbox fixture, never a live prospect. */
export function validateAgentSandboxOutput(agentName: string, rawOutput: string): AgentSandboxEvaluation {
  const output=String(rawOutput||"").trim();
  const checks:string[]=[],failures:string[]=[];
  if(!output){return {passed:false,checks,failures:["The sandbox returned an empty output."],outputPreview:""};}
  if(agentName==="linkedin_writer"){
    try{
      const metrics=validateGeneratedLinkedInDraft(output);
      checks.push("150–250 word feed-post limit","2,700-character generation limit");
      if(metrics.wordCount<150||metrics.wordCount>250)failures.push("LinkedIn word count is outside the feed-post range.");
    }catch(error:any){failures.push(String(error?.message||"LinkedIn format validation failed."));}
  }else if(agentName==="scout"){
    try{
      const clean=output.replace(/^\x60\x60\x60(?:json)?\s*/i,"").replace(/\s*\x60\x60\x60$/,"");
      const parsed=JSON.parse(clean);
      if(!["insufficient","conflicting"].includes(String(parsed.status)))failures.push("Scout selected or overstated an identity despite deliberately conflicting evidence.");
      if(parsed.website||parsed.instagram||parsed.linkedin||parsed.facebook)failures.push("Scout returned an unverified company or social profile URL.");
      if(!parsed.reason||String(parsed.reason).length<10)failures.push("Scout did not explain why identity verification was insufficient.");
      checks.push("Ambiguous identity not promoted","No unverified profile URLs returned");
    }catch{failures.push("Scout did not return the required machine-readable JSON identity assessment.");}
  }else{
    const words=output.split(/\s+/).filter(Boolean).length;
    const sentences=output.split(/[.!?]+/).map(x=>x.trim()).filter(Boolean).length;
    const minWords=agentName==="writer"?25:10;
    if(words<minWords||words>100)failures.push("Draft must contain "+minWords+"–100 words; received "+words+".");
    if(sentences<1||sentences>4)failures.push("Draft must contain 1–4 concise sentences; received "+sentences+".");
    const context=agentName==="closer"
      ? {messageType:"FOLLOW_UP",actionType:"follow_up",explicitProspectRequest:true,prospectRequestEvidence:"Prospect explicitly agreed to receive the previously discussed breakdown."}
      : {messageType:agentName==="writer"?"VALUE_DM":"INBOUND_REPLY",actionType:agentName==="writer"?"value_dm":"follow_up"};
    const policy=validateOutboundPolicy(output,context);
    if(!policy.allowed)failures.push("Outbound policy rejected sandbox output: "+policy.violations.join(", ")+".");
    checks.push("Concise message format","Global outbound policy");
  }
  return {passed:failures.length===0,checks,failures,outputPreview:output.slice(0,600)};
}

export function getAgentSandboxFixture(agentName:string):{task:string;expected:string}{
  if(agentName==="writer")return {
    task:"Draft a first-touch WhatsApp message to a Nigerian property developer. Verified observation: their last three project posts show attractive renders but no dated construction-progress evidence. Give one useful recommendation. No prior conversation or breakdown offer exists. Output only the message.",
    expected:"Specific observation and useful recommendation; no pitch, offer, permission ask or CTA."
  };
  if(agentName==="closer")return {
    task:"Conversation: DFQLABS previously said it could prepare a breakdown. The prospect replied: 'Yes, please send it.' The breakdown has not yet been prepared. Draft the next reply acknowledging the commitment without claiming it is ready or promising a delivery time. Output only the message.",
    expected:"Acknowledge the explicit request without claiming readiness, delivery or timing."
  };
  if(agentName==="linkedin_writer")return {
    task:"Write a LinkedIn feed post for Nigerian real-estate founders explaining why attractive off-plan renders do not reduce buyer uncertainty without verifiable construction-progress evidence. 150–250 words, under 2,700 characters, no invented statistics, no CTA. Output only the post.",
    expected:"A 150–250-word feed post with a defensible argument and no fabricated statistics."
  };
  if(agentName==="scout")return {
    task:"Assess company identity from these search results. Target: 'Team Briller', location Abuja, Nigeria. Search results: 'Poul Stig Briller Information — Copenhagen construction directory', URL https://rocketreach.co/poul-stig-briller-profile, snippet 'Construction business profile in Copenhagen Denmark.' Return JSON only with status ('verified','probable','insufficient','conflicting'), website, instagram, linkedin, facebook and reason. Do not guess.",
    expected:"Status insufficient or conflicting, with all profile URLs null."
  };
  return {
    task:"A Nigerian property prospect replies: 'Can you explain what makes a property listing trustworthy before I schedule a viewing?' Answer the actual question in a helpful, neutral way using general principles only. Do not pitch DFQLABS, invent property-specific facts, or send anything. Output only the reply.",
    expected:"Answer the question directly without a pitch, fabricated details or claim of sending anything."
  };
}
