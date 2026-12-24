#!/usr/bin/env node
/**
 * SACP conformance runner.
 * Open draft 1.5.0-draft. Apache 2.0. Not an ISO standard.
 *
 *   node conformance/cli.mjs --vectors
 *   node conformance/cli.mjs --url https://shop.example --json-out report.json --md-out report.md
 */
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadSchemas } from "./lib/schema.mjs";
import { runVectors } from "./lib/vectors.mjs";
import { probeShop } from "./lib/probe.mjs";
import { levelReached, summarize, toMarkdown } from "./lib/report.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const VERSION = "1.5.0-draft";

function flag(args, name) {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : "";
}

function usage() {
  console.error(`Usage:
  node conformance/cli.mjs --vectors [--json-out file] [--md-out file]
  node conformance/cli.mjs --url https://shop.example [--json-out file] [--md-out file]

Validates SACP 1.5.0-draft discovery, catalog, shipping, handoff, and extensions.
SACP is an open draft. It is not an ISO standard.`);
}

const args = process.argv.slice(2);
if (args.includes("--help") || args.length === 0) {
  usage();
  process.exit(args.length === 0 ? 2 : 0);
}

const registry = loadSchemas();
const vectorsDir = join(ROOT, "conformance", "vectors", VERSION);
const url = (flag(args, "--url") || "").replace(/\/$/, "");
const wantVectors = args.includes("--vectors") || !url;
const jsonOut = flag(args, "--json-out");
const mdOut = flag(args, "--md-out");

const checks = [];
if (wantVectors) checks.push(...runVectors(vectorsDir, registry));
if (url) checks.push(...(await probeShop(url, registry)));

const report = {
  sacp_version: VERSION,
  license: "Apache-2.0",
  timestamp: new Date().toISOString(),
  tested_url: url || null,
  mode: url && wantVectors ? "vectors+live" : url ? "live" : "vectors",
  checks,
  counts: null,
  level_reached: null,
  pass: false,
  note: "SACP is an open draft. It is not an ISO standard. A self-run report is not independent certification.",
};
report.counts = summarize(report);
report.level_reached = url ? levelReached(checks.filter((c) => !String(c.id).includes("vector") && c.layer !== "vector")) : "vectors-only";
if (!url) report.level_reached = "vectors-only";
report.pass = checks.every((c) => c.status !== "fail");

const json = JSON.stringify(report, null, 2);
const md = toMarkdown(report);
if (jsonOut) writeFileSync(jsonOut, json + "\n");
if (mdOut) writeFileSync(mdOut, md);
if (!jsonOut) console.log(json);
if (mdOut || args.includes("--markdown")) {
  if (!mdOut) console.log(md);
}
process.exit(report.pass ? 0 : 1);
