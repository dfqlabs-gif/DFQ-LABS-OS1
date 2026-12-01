import assert from "node:assert/strict";
import test from "node:test";
import { buildManagerDailyReport, buildManagerPeriodReport } from "./manager.js";

test("manager report separates confirmed outreach target from Scout sourcing and drafts", async () => {
  const db = {
    query: async (sql: string) => {
      if (sql.includes("AS total") && sql.includes("FROM leads")) return { rows: [{ total: 531, active: 518, won: 2 }] };
      if (sql.includes("FROM agent_queue")) return { rows: [{
        pending: 22, sent_today: 2, first_touch: 1, value_dm: 1, follow_ups: 0,
        inbound_replies_sent: 0, failed_today: 0, unique_prospects_contacted: 2,
        outreach_pending: 1, value_pending: 20, linkedin_pending: 1, other_pending: 0, rejected_value_today: 11,
      }] };
      if (sql.includes("agent_name='scout'")) return { rows: [{ status: "halted_circuit_breaker", summary: "Search provider quota limit." }] };
      if (sql.includes("FROM agent_logs")) return { rows: [] };
      if (sql.includes("FROM sales_learning_events")) return { rows: [{ events: 0, positive: 0, meetings: 0, conversions: 0 }] };
      if (sql.includes("FROM agent_whatsapp_events")) return { rows: [{ received: 0 }] };
      if (sql.includes("AS new_leads FROM leads")) return { rows: [{ new_leads: 0 }] };
      throw new Error("Unexpected manager report query: " + sql);
    },
  };
  const report = await buildManagerDailyReport(db as any);
  assert.match(report, /Distinct prospects with confirmed outreach: 2\/30/);
  assert.match(report, /Remaining to target: 28/);
  assert.match(report, /Outreach drafts awaiting approval: 1/);
  assert.match(report, /Value DM drafts awaiting approval: 20/);
  assert.match(report, /LinkedIn articles awaiting approval: 1/);
  assert.match(report, /Other \/ unclassified items awaiting approval: 0/);
  assert.match(report, /Total items awaiting approval: 22/);
  assert.match(report, /Rejected value DMs today: 11/);
  assert.match(report, /This is a lead-sourcing status; it does not automatically stop outreach to eligible leads already in the CRM/);
  assert.match(report, /531 total · 518 active/);
});


test("weekly and monthly reports count only confirmed sends and do not invent revenue", async () => {
  const db = {
    query: async (sql: string) => {
      if (sql.includes("FROM agent_queue")) return { rows: [{ confirmed_sends: 12, unique_prospects: 9, first_touch: 5, value_dms: 3, follow_ups: 2, response_messages: 2, failed: 1 }] };
      if (sql.includes("FROM sales_learning_events")) return { rows: [{ events: 4, positive: 3, meetings: 1, conversions: 1 }] };
      if (sql.includes("FROM prospecting_activity_events")) return { rows: [{ events: 2, meetings: 1, conversions: 0 }] };
      if (sql.includes("AS new_leads")) return { rows: [{ new_leads: 7 }] };
      if (sql.includes("AS recorded_won")) return { rows: [{ recorded_won: 2, payment_offers_not_marked_won: 1 }] };
      throw new Error("Unexpected period report query: " + sql);
    },
  };
  for (const period of ["weekly", "monthly"] as const) {
    const report = await buildManagerPeriodReport(db as any, period);
    assert.match(report, new RegExp(period.toUpperCase() + " OPERATING REPORT"));
    assert.match(report, /Unique prospects contacted: 9/);
    assert.match(report, /New CRM leads added in period: 7/);
    assert.match(report, /Current CRM records marked won: 2/);
    assert.match(report, /Confirmed revenue: unavailable/);
    assert.match(report, /Only queue records with status SENT and a sent_at timestamp count/);
  }
});
