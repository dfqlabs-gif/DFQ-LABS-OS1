import test from "node:test";
import assert from "node:assert/strict";
import { qualifyProspectPageResearch, validateValueDmDraft } from "./valueDmQuality.js";

test("page research must come from the prospect's own domain", () => {
  const good = qualifyProspectPageResearch("https://example.com/projects", [
    { title: "Example projects", url: "https://www.example.com/projects", snippet: "Residential development projects across Abuja with detailed project locations and completion information." },
  ]);
  assert.equal(good.qualified, true);
  const bad = qualifyProspectPageResearch("https://example.com/projects", [
    { title: "Generic property advice", url: "https://unrelated.test/article", snippet: "Real estate content strategies and social media recommendations for property brands." },
  ]);
  assert.equal(bad.qualified, false);
});

test("value DM rejects generic advice, CTAs and unsupported drafts", () => {
  const evidence = "Example Gardens Abuja residential development project listings include location, unit types, amenities and construction progress.";
  assert.equal(validateValueDmDraft("You should post consistently and build trust with buyers. Let me know if you want a breakdown.", evidence, "Example Gardens").valid, false);
  assert.equal(validateValueDmDraft("Your project page lists the unit types and amenities, but the construction progress is harder to assess. Adding dated site updates beside each development would help serious buyers compare delivery progress without having to ask your team for basic proof.", evidence, "Example Gardens").valid, true);
});
