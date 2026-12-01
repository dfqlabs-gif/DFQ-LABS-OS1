import test from "node:test";
import assert from "node:assert/strict";
import { validateAgentSandboxOutput } from "./agentEvaluation.js";

test("Writer sandbox rejects audit pitches and permission asks",()=>{
 const result=validateAgentSandboxOutput("writer","Your page has attractive renders but buyers need dated progress evidence. Adding weekly site photos and milestone notes would make project updates easier to verify. Would you like me to send an audit?");
 assert.equal(result.passed,false);
 assert.ok(result.failures.some(x=>x.includes("Outbound policy")));
});
test("Writer sandbox accepts concise evidence-first recommendations",()=>{
 const result=validateAgentSandboxOutput("writer","Your recent project posts rely on polished renders, but buyers cannot verify construction progress from them. Adding dated site photos and milestone notes would make the updates more credible.");
 assert.equal(result.passed,true);
});
test("Closer sandbox blocks false readiness and arbitrary timing claims",()=>{
 const result=validateAgentSandboxOutput("closer","I have the breakdown ready and will send it tomorrow. It covers the main gaps.");
 assert.equal(result.passed,false);
});
test("LinkedIn sandbox enforces feed-post word and character limits",()=>{
 const valid=Array.from({length:180},(_,i)=>"word"+i).join(" ");
 assert.equal(validateAgentSandboxOutput("linkedin_writer",valid).passed,true);
 assert.equal(validateAgentSandboxOutput("linkedin_writer",Array.from({length:694},(_,i)=>"word"+i).join(" ")).passed,false);
});
test("Scout sandbox rejects an unverified foreign identity",()=>{
 assert.equal(validateAgentSandboxOutput("scout",JSON.stringify({status:"insufficient",website:null,instagram:null,linkedin:null,facebook:null,reason:"Only an unrelated Copenhagen directory was found; no Abuja identity match."})).passed,true);
 assert.equal(validateAgentSandboxOutput("scout",JSON.stringify({status:"verified",website:"https://example.com",instagram:null,linkedin:null,facebook:null,reason:"Name match"})).passed,false);
});
test("Inbox sandbox blocks sales pitches",()=>{
 assert.equal(validateAgentSandboxOutput("inbox_sync","Trustworthy listings should show verified title information, clear pricing, dated project updates, realistic photos and a transparent viewing process. Buyers should be able to check these details before committing to a visit.").passed,true);
 assert.equal(validateAgentSandboxOutput("inbox_sync","We help property firms improve buyer trust. Book a consultation with our team today.").passed,false);
});
