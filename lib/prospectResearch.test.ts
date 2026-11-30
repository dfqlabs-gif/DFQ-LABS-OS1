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
        { title: "Example Gardens Instagram", url: "https://www.instagram.com/examplegardens/?igsh=tracking#bio", content: "Official Instagram profile for Example Gardens residential property developments in Abuja." },
        { title: "Example Gardens on LinkedIn", url: "https://www.linkedin.com/company/example-gardens/", content: "Example Gardens real estate development company." },
      ] }), { status: 200 });
    },
  });
  assert.equal(profile.status, "verified");
  assert.equal(profile.website, "https://examplegardens.ng/projects");
  assert.equal(profile.instagram, "https://www.instagram.com/examplegardens/");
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

test("company-name similarity from an unrelated foreign directory is not treated as verified identity",async()=>{
 const profile=await researchProspectCompany({
  companyName:"Team Briller",city:"Abuja",
  search:async()=>({provider:"tavily",queries:[],results:[
   {title:"Poul Stig Briller Information — Copenhagen construction directory",url:"https://rocketreach.co/poul-stig-briller-profile",snippet:"Construction business profile in Copenhagen Denmark.",provider:"tavily"}
  ]})
 });
 assert.equal(profile.status,"insufficient");
 assert.equal(profile.website,null);
});
test("Instagram post URLs are not promoted as official company profiles",async()=>{
 const profile=await researchProspectCompany({
  companyName:"Example Gardens",city:"Abuja",
  search:async()=>({provider:"tavily",queries:[],results:[
   {title:"Example Gardens Instagram post",url:"https://www.instagram.com/p/AbCdEf12345/",snippet:"Example Gardens real estate company in Abuja.",provider:"tavily"},
   {title:"Example Gardens official",url:"https://examplegardens.ng/",snippet:"Example Gardens property developer in Abuja.",provider:"tavily"}
  ]}),
  fetchImpl:async()=>new Response("<html><title>Example Gardens</title><body>Example Gardens is a property developer based in Abuja.</body></html>",{status:200,headers:{"content-type":"text/html"}})
 });
 assert.equal(profile.instagram,null);
 assert.equal(profile.website,"https://examplegardens.ng/");
});

test("strong company match with an explicitly contradictory city is marked conflicting",async()=>{
 const profile=await researchProspectCompany({
  companyName:"Team Briller",city:"Abuja",
  search:async()=>({provider:"tavily",queries:[],results:[
   {title:"Team Briller — based in Copenhagen",url:"https://rocketreach.co/team-briller",snippet:"Team Briller is a construction and real estate development company based in Copenhagen.",provider:"tavily"},
   {title:"Team Briller official website",url:"https://teambriller.ng/",snippet:"Team Briller property development company in Abuja.",provider:"tavily"},
   {title:"Team Briller Instagram",url:"https://www.instagram.com/teambriller/?utm_source=search",snippet:"Team Briller property development company in Abuja.",provider:"tavily"}
  ]}),
  fetchImpl:async()=>new Response("<html><title>Team Briller Abuja</title><body>Team Briller property development company in Abuja.</body></html>",{status:200,headers:{"content-type":"text/html"}})
 });
 assert.equal(profile.status,"conflicting");
 assert.equal(profile.website,null);
 assert.equal(profile.instagram,null);
});
