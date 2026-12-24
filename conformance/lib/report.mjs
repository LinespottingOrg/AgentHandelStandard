/** Conformance report writers. Open draft 1.5.0. Not an ISO standard. */

export function summarize(report) {
  const counts = { pass: 0, fail: 0, skip: 0, warn: 0 };
  for (const c of report.checks) counts[c.status] = (counts[c.status] || 0) + 1;
  return counts;
}

export function toMarkdown(report) {
  const counts = summarize(report);
  const lines = [
    "# SACP conformance report",
    "",
    "SACP is an open draft, version `" + report.sacp_version + "`, under the Apache License 2.0. It is not an ISO standard.",
    "",
    "- Tested URL: " + (report.tested_url || "(offline vectors)"),
    "- Timestamp: " + report.timestamp,
    "- Mode: " + report.mode,
    "- Claimed level reached: " + (report.level_reached || "none"),
    "- Result: " + (report.pass ? "pass" : "fail"),
    "- Counts: pass " + counts.pass + ", fail " + counts.fail + ", skip " + counts.skip + ", warn " + counts.warn,
    "",
    "A self-run report is not independent certification.",
    "",
    "| Status | Layer | Check | Detail |",
    "| --- | --- | --- | --- |",
  ];
  for (const c of report.checks) {
    const detail = (c.detail || "").replace(/\|/g, "/");
    lines.push("| " + c.status + " | " + c.layer + " | " + c.id + " | " + detail + " |");
  }
  lines.push("");
  return lines.join("\n");
}

export function levelReached(checks) {
  const failed = (id) => checks.some((c) => c.id === id && c.status === "fail");
  const passed = (id) => checks.some((c) => c.id === id && c.status === "pass");
  const level1 = ["discovery.document", "catalog.search", "catalog.product", "shipping.quote", "handoff.schema"].every(
    (id) => passed(id) || checks.some((c) => c.id === id && c.status === "skip"),
  ) && !["discovery.document", "catalog.search", "shipping.quote"].some(failed);
  if (!level1 || failed("discovery.document") || failed("catalog.search")) return "none";
  const l1fail = checks.some((c) => c.level === 1 && c.status === "fail");
  if (l1fail) return "none";
  const l2fail = checks.some((c) => c.level === 2 && c.status === "fail");
  if (l2fail) return "Level 1: SACP Compatible";
  const l2needed = checks.filter((c) => c.level === 2 && c.status !== "skip");
  if (!l2needed.length || l2needed.some((c) => c.status !== "pass" && c.status !== "warn")) {
    return "Level 1: SACP Compatible";
  }
  const l3fail = checks.some((c) => c.level === 3 && c.status === "fail");
  const l3pass = checks.filter((c) => c.level === 3 && c.status === "pass");
  if (!l3fail && l3pass.length) return "Level 3: SACP Trusted Commerce";
  return "Level 2: SACP Verified";
}
