import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { validateApprovedLinkedInDraft } from "./linkedin.js";

test("accepts exact approved LinkedIn content and counts Unicode code points", () => {
  const content = "Hello 👋\n\nA complete founder-approved post.";
  const hash = createHash("sha256").update(content, "utf8").digest("hex");
  const result = validateApprovedLinkedInDraft(content, hash, Array.from(content).length);
  assert.equal(result.contentHash, hash);
  assert.equal(result.characterCount, Array.from(content).length);
  assert.equal(result.wordCount, 6);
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

test("generated LinkedIn feed post must contain 250–350 words and stay under 2,700 characters", () => {
  const valid = Array.from({ length: 260 }, (_, i) => "word" + i).join(" ");
  assert.deepEqual(validateGeneratedLinkedInDraft(valid), { characterCount: Array.from(valid).length, wordCount: 260 });
});
test("generated LinkedIn post rejects 694-word output before Telegram review", () => {
  const oversized = Array.from({ length: 694 }, (_, i) => "word" + i).join(" ");
  assert.throws(() => validateGeneratedLinkedInDraft(oversized), /2,700-character|250–350 words/);
});
test("generated LinkedIn post rejects short drafts", () => {
  assert.throws(() => validateGeneratedLinkedInDraft("Too short."), /too short/);
});
