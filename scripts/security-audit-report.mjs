import { spawnSync } from "node:child_process";

const result = spawnSync("npm", ["audit", "--json"], {
  encoding: "utf8",
  maxBuffer: 20 * 1024 * 1024,
});
let report;
try {
  report = JSON.parse(result.stdout || "{}");
} catch {
  console.log("OS1_NPM_AUDIT_PARSE_ERROR " + JSON.stringify({
    status: result.status,
    stderr: String(result.stderr || "").slice(0, 1000),
    stdout: String(result.stdout || "").slice(0, 1000),
  }));
  process.exit(0);
}
const packages = Object.entries(report.vulnerabilities || {}).map(([name, item]) => ({
  name,
  severity: item.severity,
  range: item.range,
  fixAvailable: item.fixAvailable,
  via: (item.via || []).map((entry) => typeof entry === "string" ? entry : ({
    name: entry.name,
    title: entry.title,
    url: entry.url,
    range: entry.range,
  })),
}));
console.log("OS1_NPM_AUDIT " + JSON.stringify({
  counts: report.metadata?.vulnerabilities || null,
  packages,
}));
