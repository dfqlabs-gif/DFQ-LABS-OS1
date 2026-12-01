import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { parseLinkedInCommand, validateApprovedLinkedInDraft, validateGeneratedLinkedInArticle } from "./linkedin.js";

test("accepts exact approved LinkedIn content and counts Unicode code points", () => {
  const content = Array.from({length:150},(_,i)=>"word"+i).join(" ")+" 👋";
  const hash = createHash("sha256").update(content, "utf8").digest("hex");
  const result = validateApprovedLinkedInDraft(content, hash, Array.from(content).length);
  assert.equal(result.contentHash, hash);
  assert.equal(result.characterCount, Array.from(content).length);
  assert.equal(result.wordCount, 151);
});

test("rejects content changed after founder approval", () => {
  const approved = "Original complete post.";
  const hash = createHash("sha256").update(approved, "utf8").digest("hex");
  assert.throws(
    () => validateApprovedLinkedInDraft(approved + " changed", hash, Array.from(approved).length),
    /hash does not match|character count does not match/,
  );
});

test("rejects empty content and posts beyond the feed character limit", () => {
  assert.throws(() => validateApprovedLinkedInDraft("", "", 0), /empty/);
  const long = "x".repeat(3001);
  const hash = createHash("sha256").update(long, "utf8").digest("hex");
  assert.throws(() => validateApprovedLinkedInDraft(long, hash, long.length), /3,000-character limit/);
});

import { validateGeneratedLinkedInDraft } from "./linkedin.js";

test("generated LinkedIn feed post must contain 150–250 words",()=>{const valid=Array.from({length:180},(_,i)=>"word"+i).join(" ");assert.deepEqual(validateGeneratedLinkedInDraft(valid),{characterCount:Array.from(valid).length,wordCount:180});});
test("generated LinkedIn post rejects 694-word output",()=>{const long=Array.from({length:694},(_,i)=>"word"+i).join(" ");assert.throws(()=>validateGeneratedLinkedInDraft(long),/2,700-character|150–250 words/);});
test("approved LinkedIn posts reject 300-word drafts",()=>{const content=Array.from({length:300},(_,i)=>"word"+i).join(" "),hash=createHash("sha256").update(content,"utf8").digest("hex");assert.throws(()=>validateApprovedLinkedInDraft(content,hash,Array.from(content).length),/150–250 words/);});
test("generated LinkedIn post rejects short drafts", () => {
  assert.throws(() => validateGeneratedLinkedInDraft("Too short."), /too short/);
});

test("long-form LinkedIn articles use a separate 600–900 word manual-draft validator",()=>{
 const article=Array.from({length:700},(_,i)=>"articleword"+i).join(" ");
 const metrics=validateGeneratedLinkedInArticle(article);
 assert.equal(metrics.wordCount,700);
 assert.throws(()=>validateGeneratedLinkedInArticle("short article"),/600–900 words/);
 assert.throws(()=>validateGeneratedLinkedInArticle(Array.from({length:901},(_,i)=>"word"+i).join(" ")),/600–900 words/);
});

test("LinkedIn commands keep feed posts and long-form articles distinct",()=>{
 assert.deepEqual(parseLinkedInCommand("/linkedin article Buyer hesitation after viewing"),{contentType:"article",topic:"Buyer hesitation after viewing"});
 assert.deepEqual(parseLinkedInCommand("/linkedin post Trust signals in off-plan sales"),{contentType:"feed_post",topic:"Trust signals in off-plan sales"});
 assert.deepEqual(parseLinkedInCommand("Write a LinkedIn article about title confidence"),{contentType:"article",topic:"about title confidence"});
 assert.equal(parseLinkedInCommand("Tell me about real estate content"),null);
});
