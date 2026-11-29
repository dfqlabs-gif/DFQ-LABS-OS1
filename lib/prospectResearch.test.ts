import assert from "node:assert/strict";
import test from "node:test";
import { researchProspectCompany } from "./prospectResearch.js";

test("company-name research finds public site and social profiles without a CRM URL", async () => {
  const profile = await researchProspectCompany({
    companyName: "Example Gardens",
    city: "Abuja",
    env: { WEB_SEARCH_PROVIDER_ORDER: "tavily", TAVILY_API_KEY: "test" },
    fetchImpl: async (_input, init) => {
      if (String(_input).startsWith("https://examplegardens.ng/")) {
        return new Response("<html><title>Example Gardens Projects</title><body>Residential projects in Abuja. Project pages list unit types and amenities but do not show dated construction progress updates.</body></html>", { status: 200, headers: { "content-type": "text/html" } });
      }
      const body = JSON.parse(String(init?.body));
      assert.equal(body.include_answer, false);
      return new Response(JSON.stringify({ results: [
        { title: "Example Gardens | Property Developer", url: "https://examplegardens.ng/projects", content: "Example Gardens is a property developer in Abuja with residential projects and project updates." },
        { title: "Example Gardens Instagram", url: "https://www.instagram.com/examplegardens/", content: "Official Instagram profile for Example Gardens residential property developments in Abuja." },
        { title: "Example Gardens on LinkedIn", url: "https://www.linkedin.com/company/example-gardens/", content: "Example Gardens real estate development company." },
      ] }), { status: 200 });
    },
  });
  assert.equal(profile.status, "verified");
  assert.equal(profile.website, "https://examplegardens.ng/projects");
  assert.match(profile.instagram || "", /instagram\.com/);
  assert.ok(profile.sources.length >= 2);
  assert.match(profile.pageEvidence, /construction progress updates/);
});

test("company research does not promote unrelated same-category results", async () => {
  const profile = await researchProspectCompany({
    companyName: "Blue Horizon Estates",
    env: { WEB_SEARCH_PROVIDER_ORDER: "tavily", TAVILY_API_KEY: "test" },
    fetchImpl: async () => new Response(JSON.stringify({ results: [
      { title: "Abuja Real Estate Tips", url: "https://unrelated.example/blog", content: "Real estate property tips for buyers in Abuja." },
    ] }), { status: 200 }),
  });
  assert.equal(profile.status, "insufficient");
  assert.equal(profile.website, null);
});
